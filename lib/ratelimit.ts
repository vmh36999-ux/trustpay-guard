
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

export type LimitResult = {
  ok: boolean;
  /** Số giây cần chờ trước khi thử lại; 0 nếu được phép */
  retryAfter: number;
};

// In-memory fallback: chỉ phù hợp development hoặc khi chưa cấu hình Upstash.
const mem = new Map<string, number[]>();

// Mỗi cấu hình (limit, windowSec) sử dụng một Ratelimit instance riêng.
const upstash = new Map<string, Ratelimit>();

// Dùng chung một Redis connection.
let redis: Redis | null = null;

/**
 * Giới hạn tần suất request.
 *
 * - Có Upstash: dùng Redis, hoạt động giữa nhiều serverless instances.
 * - Không có Upstash: dùng in-memory, phù hợp development.
 * - Redis lỗi: fail-open để không chặn nhầm người dùng thật.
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

  const hasUpstash =
    !!process.env.UPSTASH_REDIS_REST_URL &&
    !!process.env.UPSTASH_REDIS_REST_TOKEN;

  if (hasUpstash) {
    const configId = `${limit}:${windowSec}`;

    let limiter = upstash.get(configId);

    if (!limiter) {
      redis ??= Redis.fromEnv();

      limiter = new Ratelimit({
        redis,
        limiter: Ratelimit.slidingWindow(
          limit,
          `${windowSec} s`,
        ),
        prefix: `tpg:${configId}`,
      });

      upstash.set(configId, limiter);
    }

    try {
      const result = await limiter.limit(key);

      return {
        ok: result.success,
        retryAfter: result.success
          ? 0
          : Math.max(
            1,
            Math.ceil((result.reset - Date.now()) / 1000),
          ),
      };
    } catch (error) {
      // Redis lỗi không được làm gián đoạn luồng quét.
      console.error("[RATE_LIMIT] Upstash unavailable:", error);

      return {
        ok: true,
        retryAfter: 0,
      };
    }
  }

  // Không có Upstash: sử dụng in-memory fallback.
  const now = Date.now();
  const windowMs = windowSec * 1000;

  // Tách dữ liệu theo cả key và cấu hình.
  // Tránh hai endpoint dùng chung một key nhưng khác giới hạn.
  const memoryKey = `${limit}:${windowSec}:${key}`;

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

  // Dọn các key hết hạn để tránh Map tăng vô hạn.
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
