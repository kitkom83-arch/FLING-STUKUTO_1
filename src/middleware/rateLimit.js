const { fail } = require("../utils/response");

const RATE_LIMIT_STORE_KIND = "memory-single-process";
const DEFAULT_MAX_ENTRIES = 10_000;

function createRateLimit({ windowMs, max, keyPrefix, maxEntries = DEFAULT_MAX_ENTRIES }) {
  if (!Number.isInteger(maxEntries) || maxEntries < 1) {
    throw new TypeError("maxEntries must be a positive integer");
  }

  const clients = new Map();

  function rateLimit(req, res, next) {
    const now = Date.now();
    const clientAddress = req.ip || (req.socket && req.socket.remoteAddress) || "unknown";
    const key = `${keyPrefix}:${clientAddress}`;
    const current = clients.get(key);
    const entry = !current || current.resetAt <= now
      ? { count: 0, resetAt: now + windowMs }
      : current;

    entry.count += 1;
    if (!current && clients.size >= maxEntries) {
      clients.delete(clients.keys().next().value);
    } else if (current) {
      clients.delete(key);
    }
    clients.set(key, entry);
    res.setHeader("RateLimit-Limit", String(max));
    res.setHeader("RateLimit-Remaining", String(Math.max(0, max - entry.count)));
    res.setHeader("RateLimit-Reset", String(Math.ceil(entry.resetAt / 1000)));

    if (entry.count > max) {
      res.setHeader("Retry-After", String(Math.ceil((entry.resetAt - now) / 1000)));
      return fail(res, "Too many requests", 429);
    }
    return next();
  }

  rateLimit.getStoreSize = () => clients.size;
  return rateLimit;
}

module.exports = { DEFAULT_MAX_ENTRIES, RATE_LIMIT_STORE_KIND, createRateLimit };
