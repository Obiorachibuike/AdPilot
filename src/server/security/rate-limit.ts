import { AppError } from "@/server/errors";

interface RateBucket {
  timestamps: number[];
}

const buckets = new Map<string, RateBucket>();

export function enforceRateLimit(
  key: string,
  limit: number,
  windowMs: number
): { remaining: number } {
  const now = Date.now();
  const cutoff = now - windowMs;
  const bucket = buckets.get(key) ?? { timestamps: [] };
  bucket.timestamps = bucket.timestamps.filter((t) => t > cutoff);

  if (bucket.timestamps.length >= limit) {
    throw new AppError(
      429,
      "RATE_LIMIT_EXCEEDED",
      "Too many requests. Please wait before trying again."
    );
  }

  bucket.timestamps.push(now);
  buckets.set(key, bucket);
  return { remaining: Math.max(0, limit - bucket.timestamps.length) };
}

export function resetRateLimitsForTests(): void {
  buckets.clear();
}
