import { createHash, randomUUID } from "crypto";
import { createClient } from "redis";

export type LimitResult = {
  ok: boolean;
  /** Số giây cần chờ trước khi thử lại; 0 nếu được phép */
  retryAfter: number;
};

// In-memory fallback chỉ dùng khi chưa cấu hình REDIS_URL.
const mem = new Map<string, number[]>();

// Dùng chung một Redis connection trong mỗi Node.js process.
type RedisClient = ReturnType<typeof createClient>;

let redisClient: RedisClient | null = null;
let redisConnectPromise: Promise<RedisClient> | null = null;

/**
 * Sliding-window Lua script.
 *
 * Redis TIME bảo đảm các request dùng chung thời gian phía Redis.
 * Sorted Set lưu timestamp của từng request.
 * Toàn bộ thao tác được thực hiện nguyên tử trong một script.
 */
const SLIDING_WINDOW_SCRIPT = `
local time = redis.call('TIME')
local now = (tonumber(time[1]) * 1000) + math.floor(tonumber(time[2]) / 1000)

local window_ms = tonumber(ARGV[1])
local limit = tonumber(ARGV[2])

redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now - window_ms)

local count = redis.call('ZCARD', KEYS[1])

if count >= limit then
  local oldest = redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')
  local retry_ms = window_ms - (now - tonumber(oldest[2]))

  return { 0, math.max(1, math.ceil(retry_ms / 1000)) }
end

redis.call('ZADD', KEYS[1], now, ARGV[3])
redis.call('PEXPIRE', KEYS[1], window_ms)

return { 1, 0 }
`;

function hashKey(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

/**
 * Lấy Redis client dùng chung.
 *
 * - REDIS_URL có cấu hình: kết nối Redis.
 * - Không có REDIS_URL: trả về null để dùng in-memory.
 * - Không tự động reconnect vô hạn khi Redis mất kết nối.
 */
async function getRedisClient(): Promise<RedisClient | null> {
  const url = process.env.REDIS_URL?.trim();

  if (!url) {
    return null;
  }

  redisClient ??= createClient({
    url,
    disableOfflineQueue: true,
    socket: {
      connectTimeout: 3000,
      reconnectStrategy: false,
    },
  });

  if (!redisConnectPromise && !redisClient.isOpen) {
    const pending = redisClient.connect();

    redisConnectPromise = pending;

    try {
      await pending;
    } finally {
      if (redisConnectPromise === pending) {
        redisConnectPromise = null;
      }
    }
  } else if (redisConnectPromise) {
    await redisConnectPromise;
  }

  return redisClient;
}

/**
 * In-memory sliding-window fallback.
 */
function memoryRateLimit(
  key: string,
  limit: number,
  windowSec: number,
): LimitResult {
  const now = Date.now();
  const windowMs = windowSec * 1000;
  const memoryKey = `${limit}:${windowSec}:${hashKey(key)}`;

  const timestamps = (mem.get(memoryKey) ?? []).filter(
    (timestamp) => now - timestamp < windowMs,
  );

  if (timestamps.length >= limit) {
    mem.set(memoryKey, timestamps);

    return {
      ok: false,
      retryAfter: Math.max(
        1,
        Math.ceil(
          (timestamps[0] + windowMs - now) / 1000,
        ),
      ),
    };
  }

  timestamps.push(now);
  mem.set(memoryKey, timestamps);

  // Dọn các key hết hạn khi Map phát triển lớn.
  if (mem.size > 5000) {
    for (const [storedKey, values] of mem) {
      const activeValues = values.filter(
        (timestamp) => now - timestamp < windowMs,
      );

      if (activeValues.length === 0) {
        mem.delete(storedKey);
      } else {
        mem.set(storedKey, activeValues);
      }
    }
  }

  return {
    ok: true,
    retryAfter: 0,
  };
}

/**
 * Giới hạn tần suất request.
 *
 * - Có REDIS_URL: dùng Redis sliding window.
 * - Không có REDIS_URL: dùng in-memory fallback.
 * - Redis lỗi: fail-open để không làm gián đoạn luồng quét.
 */
export async function rateLimitInfo(
  key: string,
  limit = 12,
  windowSec = 60,
): Promise<LimitResult> {
  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    !Number.isInteger(windowSec) ||
    windowSec < 1
  ) {
    throw new Error("Rate limit configuration không hợp lệ");
  }

  if (process.env.REDIS_URL?.trim()) {
    try {
      const client = await getRedisClient();

      if (!client) {
        return {
          ok: true,
          retryAfter: 0,
        };
      }

      // Không lưu IP hoặc user ID nguyên bản trong Redis key.
      const redisKey =
        `tpg:ratelimit:${limit}:${windowSec}:${hashKey(key)}`;

      const result = await client.eval(SLIDING_WINDOW_SCRIPT, {
        keys: [redisKey],
        arguments: [
          String(windowSec * 1000),
          String(limit),
          randomUUID(),
        ],
      }) as number[];

      return {
        ok: Number(result[0]) === 1,
        retryAfter: Number(result[1]) || 0,
      };
    } catch {
      // Không ghi URL, mật khẩu, IP hoặc nội dung request vào log.
      console.error("[RATE_LIMIT] Redis unavailable; request allowed");

      return {
        ok: true,
        retryAfter: 0,
      };
    }
  }

  return memoryRateLimit(key, limit, windowSec);
}

/**
 * Giữ nguyên chữ ký cũ để các API hiện tại không bị ảnh hưởng.
 */
export async function rateLimit(
  key: string,
  limit = 12,
  windowSec = 60,
): Promise<boolean> {
  const result = await rateLimitInfo(
    key,
    limit,
    windowSec,
  );

  return result.ok;
}

/**
 * Tạo key theo IP và prefix của endpoint.
 */
export function clientKey(
  req: Request,
  prefix: string,
): string {
  const ip =
    req.headers
      .get("x-forwarded-for")
      ?.split(",")[0]
      ?.trim() || "anon";

  return `${prefix}:${ip}`;
}