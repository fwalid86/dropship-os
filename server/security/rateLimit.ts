import type express from 'express';

export interface RateLimiterOptions {
  keyPrefix: string;
  windowMs: number;
  maxRequests: number;
  message?: string;
}

interface BucketEntry {
  timestamps: number[];
}

export class SlidingWindowRateLimiter {
  private readonly buckets = new Map<string, BucketEntry>();
  private readonly windowMs: number;
  private readonly maxRequests: number;
  private readonly keyPrefix: string;

  constructor(options: Pick<RateLimiterOptions, 'keyPrefix' | 'windowMs' | 'maxRequests'>) {
    this.keyPrefix = options.keyPrefix;
    this.windowMs = Math.max(1000, options.windowMs);
    this.maxRequests = Math.max(1, options.maxRequests);
  }

  check(subjectKey: string, nowMs = Date.now()): {
    allowed: boolean;
    remaining: number;
    retryAfterSeconds: number;
  } {
    const key = `${this.keyPrefix}:${subjectKey}`;
    const cutoff = nowMs - this.windowMs;
    const entry = this.buckets.get(key) || { timestamps: [] };
    const recent = entry.timestamps.filter((ts) => ts > cutoff);

    if (recent.length >= this.maxRequests) {
      const oldestInWindow = recent[0] ?? nowMs;
      const retryAfterMs = Math.max(1000, oldestInWindow + this.windowMs - nowMs);
      this.buckets.set(key, { timestamps: recent });
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
      };
    }

    recent.push(nowMs);
    this.buckets.set(key, { timestamps: recent });

    // Opportunistic prune to keep memory bounded
    if (this.buckets.size > 5000) {
      for (const [k, v] of this.buckets.entries()) {
        if (v.timestamps.every((ts) => ts <= cutoff)) {
          this.buckets.delete(k);
        }
      }
    }

    return {
      allowed: true,
      remaining: Math.max(0, this.maxRequests - recent.length),
      retryAfterSeconds: 0,
    };
  }
}

export function createRateLimiter(options: RateLimiterOptions): express.RequestHandler {
  const limiter = new SlidingWindowRateLimiter(options);

  return (req, res, next) => {
    const authedUid = (req as express.Request & { authUser?: { uid?: string } }).authUser?.uid;
    const ip =
      req.ip ||
      (typeof req.headers['x-forwarded-for'] === 'string'
        ? req.headers['x-forwarded-for'].split(',')[0]?.trim()
        : '') ||
      req.socket?.remoteAddress ||
      'unknown';
    const subject = authedUid ? `uid:${authedUid}` : `ip:${ip}`;
    const verdict = limiter.check(subject);

    res.setHeader('X-RateLimit-Limit', String(options.maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(verdict.remaining));

    if (!verdict.allowed) {
      res.setHeader('Retry-After', String(verdict.retryAfterSeconds));
      res.status(429).json({
        ok: false,
        error: 'RATE_LIMIT_EXCEEDED',
        retryAfterSeconds: verdict.retryAfterSeconds,
        message:
          options.message ||
          `Terlalu banyak permintaan ke server. Silakan tunggu ${verdict.retryAfterSeconds} detik lalu coba lagi.`,
      });
      return;
    }

    next();
  };
}
