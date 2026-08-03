"use strict";

// Lightweight in-memory rate limiter (no external dependency, so a VPS that
// pulls code before `npm install` still boots). Fixed-window counter per key.
// Good enough for a single-process pm2 app to blunt brute-force + API floods.
// For multi-process/multi-VPS later, swap the store for Redis.

// key -> { count, resetAt }
const buckets = new Map();

// Periodically drop expired buckets so memory can't grow unbounded under a
// flood of unique IPs. Unref so it never keeps the process alive.
const SWEEP_MS = 60 * 1000;
const sweeper = setInterval(() => {
  const now = Date.now();
  for (const [key, b] of buckets) {
    if (b.resetAt <= now) buckets.delete(key);
  }
}, SWEEP_MS);
if (sweeper.unref) sweeper.unref();

// Best-effort client IP (works behind nginx/Cloudflare which set X-Forwarded-For).
function clientIp(req) {
  const xff = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  return xff || req.ip || (req.connection && req.connection.remoteAddress) || "unknown";
}

// createRateLimit({ windowMs, max, keyPrefix, message }) -> express middleware.
// Blocks a key once it exceeds `max` requests inside `windowMs`, returning 429
// with a Retry-After header. Fails OPEN on any internal error (never blocks a
// legit user because of a limiter bug).
function createRateLimit(options = {}) {
  const windowMs = Number(options.windowMs) || 60 * 1000;
  const max = Number(options.max) || 300;
  const keyPrefix = options.keyPrefix || "rl";
  const message = options.message || "คำขอถี่เกินไป กรุณารอสักครู่แล้วลองใหม่";

  return function rateLimit(req, res, next) {
    try {
      const key = `${keyPrefix}:${clientIp(req)}`;
      const now = Date.now();
      let bucket = buckets.get(key);
      if (!bucket || bucket.resetAt <= now) {
        bucket = { count: 0, resetAt: now + windowMs };
        buckets.set(key, bucket);
      }
      bucket.count += 1;
      const remaining = Math.max(0, max - bucket.count);
      res.setHeader("X-RateLimit-Limit", String(max));
      res.setHeader("X-RateLimit-Remaining", String(remaining));
      if (bucket.count > max) {
        const retryAfter = Math.ceil((bucket.resetAt - now) / 1000);
        res.setHeader("Retry-After", String(retryAfter));
        return res.status(429).json({ success: false, message, errors: { retryAfter } });
      }
      return next();
    } catch (_e) {
      return next(); // fail open
    }
  };
}

module.exports = { createRateLimit };
