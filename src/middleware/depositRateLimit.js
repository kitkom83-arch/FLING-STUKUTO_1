const { fail } = require("../utils/response");
const systemAudit = require("../services/systemAudit.service");

/**
 * Lightweight in-memory sliding-window rate limiter for deposit endpoints.
 * Keyed per user (falls back to IP for unauthenticated calls). Prevents a
 * member from spamming deposit creation / slip verification which could abuse
 * the auto-credit pipeline. Blocked attempts are recorded in the system audit
 * log (category="security", action="rate_limited").
 *
 * Note: in-memory state is per-process. For a single-node PM2 deployment this
 * is sufficient; a multi-node setup would swap this for a shared store (Redis).
 */

const DEFAULTS = { windowMs: 60 * 1000, max: 8 };
const buckets = new Map(); // key -> number[] (timestamps within window)

function prune(timestamps, windowStart) {
  let i = 0;
  while (i < timestamps.length && timestamps[i] < windowStart) i += 1;
  return i > 0 ? timestamps.slice(i) : timestamps;
}

// Periodically drop empty buckets so the map does not grow unbounded.
setInterval(() => {
  const now = Date.now();
  for (const [key, list] of buckets) {
    const pruned = prune(list, now - DEFAULTS.windowMs);
    if (pruned.length === 0) buckets.delete(key);
    else buckets.set(key, pruned);
  }
}, 5 * 60 * 1000).unref?.();

function depositRateLimit(options = {}) {
  const windowMs = options.windowMs || DEFAULTS.windowMs;
  const max = options.max || DEFAULTS.max;

  return function rateLimiter(req, res, next) {
    const now = Date.now();
    const windowStart = now - windowMs;
    const userId = req.user && req.user.id;
    const key = `${req.siteId || "-"}:${userId || req.ip || "anon"}`;

    const existing = prune(buckets.get(key) || [], windowStart);

    if (existing.length >= max) {
      const retryAfterSec = Math.ceil((existing[0] + windowMs - now) / 1000);
      res.set("Retry-After", String(Math.max(retryAfterSec, 1)));
      // Fire-and-forget audit; never block the response on logging.
      systemAudit.logSystemEvent({
        siteId: req.siteId,
        userId: userId || null,
        category: "security",
        action: "rate_limited",
        status: "blocked",
        channel: "deposit",
        ip: req.ip,
        metadata: { path: req.originalUrl, method: req.method, windowMs, max },
      });
      return fail(res, "คำขอฝากถี่เกินไป กรุณารอสักครู่แล้วลองใหม่", 429, { retryAfterSec });
    }

    existing.push(now);
    buckets.set(key, existing);
    return next();
  };
}

module.exports = depositRateLimit;
