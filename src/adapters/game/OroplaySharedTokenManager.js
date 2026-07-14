"use strict";

const FALLBACK_TTL_MS = 5 * 60 * 1000;
const SKEW_MS = 60 * 1000;
const DEFAULT_COOLDOWN_MS = 30 * 1000;
const sharedManagers = new Map();

function fail(message, statusCode = 502) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function baseUrl(environment) {
  return String(environment.OROPLAY_BASE_URL || "").trim().replace(/\/+$/, "");
}

function cooldownMs(response, now) {
  const retryAfter = String(response?.headers?.get?.("retry-after") || "").trim();
  if (/^\d+$/.test(retryAfter)) return Math.max(1000, Number(retryAfter) * 1000);
  const retryDate = Date.parse(retryAfter);
  if (Number.isFinite(retryDate) && retryDate > now) return retryDate - now;
  const reset = Number(response?.headers?.get?.("x-ratelimit-reset"));
  if (Number.isFinite(reset) && reset * 1000 > now) return reset * 1000 - now;
  return DEFAULT_COOLDOWN_MS;
}

function tokenValue(payload) {
  return String(payload?.token ?? payload?.accessToken ?? payload?.access_token ?? payload?.data?.token ?? "").trim();
}

function expiresAt(payload, now) {
  const seconds = Number(payload?.expiration ?? payload?.data?.expiration);
  const providerExpiry = Number.isFinite(seconds) ? seconds * 1000 - SKEW_MS : 0;
  return providerExpiry > now ? providerExpiry : now + FALLBACK_TTL_MS;
}

class OroplaySharedTokenManager {
  constructor({ environment = process.env, fetchImpl = global.fetch, now = () => Date.now() } = {}) {
    if (typeof fetchImpl !== "function") throw fail("OroPlay token fetch is unavailable.", 503);
    this.environment = environment;
    this.fetchImpl = fetchImpl;
    this.now = now;
    this.cached = null;
    this.inFlight = null;
    this.cooldownUntil = 0;
  }

  async token() {
    const now = this.now();
    if (this.cached && this.cached.expiresAt > now) return this.cached.value;
    if (this.cooldownUntil > now) {
      throw fail(`OroPlay token retry is delayed for ${Math.ceil((this.cooldownUntil - now) / 1000)} seconds.`, 503);
    }
    if (this.inFlight) return this.inFlight;

    this.inFlight = (async () => {
      const response = await this.fetchImpl(`${baseUrl(this.environment)}/auth/createtoken`, {
        method: "POST",
        headers: { Accept: "application/json", "Content-Type": "application/json", "X-Client-Id": String(this.environment.OROPLAY_CLIENT_ID || "").trim(), "X-Client-Secret": String(this.environment.OROPLAY_CLIENT_SECRET || "").trim() },
        body: JSON.stringify({
          clientId: String(this.environment.OROPLAY_CLIENT_ID || "").trim(),
          clientSecret: String(this.environment.OROPLAY_CLIENT_SECRET || "").trim(),
        }),
      });
      const payload = response && typeof response.json === "function" ? await response.json().catch(() => ({})) : {};
      if (!response || !response.ok || payload?.success === false) {
        if (response?.status === 429) this.cooldownUntil = this.now() + cooldownMs(response, this.now());
        throw fail(`OroPlay token request failed${response ? ` with HTTP ${response.status}` : " before an HTTP response"}`, 502);
      }
      const value = tokenValue(payload);
      if (!value) throw fail("OroPlay token was not returned.", 502);
      this.cached = { value, expiresAt: expiresAt(payload, this.now()) };
      return value;
    })();

    try {
      return await this.inFlight;
    } finally {
      this.inFlight = null;
    }
  }
}

function key(environment) {
  return [baseUrl(environment), environment.OROPLAY_CLIENT_ID, environment.OROPLAY_CLIENT_SECRET].join("\u0000");
}

function getSharedOroplayTokenManager(options = {}) {
  const environment = options.environment || process.env;
  const managerKey = key(environment);
  if (!sharedManagers.has(managerKey)) sharedManagers.set(managerKey, new OroplaySharedTokenManager(options));
  return sharedManagers.get(managerKey);
}

module.exports = { OroplaySharedTokenManager, getSharedOroplayTokenManager };