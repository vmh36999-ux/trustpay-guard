import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

const mem = new Map<string, number[]>();
let upstash: Ratelimit | null = null;

/** Trả true nếu được phép. Không có Upstash thì dùng in-memory (chỉ phù hợp dev). */
export async function rateLimit(key: string, limit = 12, windowSec = 60): Promise<boolean> {
  if (process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN) {
    upstash ??= new Ratelimit({
      redis: Redis.fromEnv(),
      limiter: Ratelimit.slidingWindow(limit, `${windowSec} s`),
    });
    return (await upstash.limit(key)).success;
  }
  const now = Date.now();
  const arr = (mem.get(key) ?? []).filter((t) => now - t < windowSec * 1000);
  if (arr.length >= limit) return false;
  arr.push(now);
  mem.set(key, arr);
  return true;
}

export function clientKey(req: Request, prefix: string) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "anon";
  return `${prefix}:${ip}`;
}
