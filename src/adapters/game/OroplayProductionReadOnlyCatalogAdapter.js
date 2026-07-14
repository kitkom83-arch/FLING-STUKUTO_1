"use strict";

const CACHE_TTL_MS = 5 * 60 * 1000;
const RATE_LIMIT_FALLBACK_MS = 15 * 60 * 1000;
const EXPECTED_BASE_URL = "https://bs.sxvwlkohlv.com/api/v2";
const EXPECTED_CLIENT_ID = "MAHA289";
const REQUIRED_ACK = "I_ACKNOWLEDGE_PRODUCTION_CATALOG_READ_ONLY";
const ALLOWED_OPERATIONS = Object.freeze({ token: { method: "POST", path: "auth/createtoken" }, vendors: { method: "GET", path: "vendors/list" }, games: { method: "POST", path: "games/list" } });

function fail(message, statusCode = 503) { const error = new Error(message); error.statusCode = statusCode; return error; }
function retryAfterMs(value, now) {
  const raw = String(value || "").trim();
  if (/^\d+$/.test(raw)) return Math.max(Number(raw) * 1000, 1000);
  const at = Date.parse(raw);
  return Number.isFinite(at) && at > now ? at - now : RATE_LIMIT_FALLBACK_MS;
}
function normalizeBaseUrl(value) { try { const parsed = new URL(String(value || "").trim()); const pathname = parsed.pathname.replace(/\/+$/, "") || "/"; return `${parsed.protocol}//${parsed.hostname.toLowerCase()}${parsed.port ? `:${parsed.port}` : ""}${pathname}`; } catch (_error) { return ""; } }
function isProductionReadOnlyRequested(environment = process.env) { return String(environment.OROPLAY_CATALOG_MODE || "").trim().toLowerCase() === "production-read-only"; }
function assertProductionReadOnlyConfiguration(environment = process.env) {
  if (String(environment.OROPLAY_ENABLED || "").trim() !== "1") throw fail("OroPlay production read-only catalog is disabled.");
  if (String(environment.OROPLAY_MODE || "").trim().toLowerCase() !== "transfer") throw fail("OroPlay production read-only catalog requires transfer mode.");
  if (!isProductionReadOnlyRequested(environment)) throw fail("OroPlay production read-only catalog mode is required.");
  if (String(environment.OROPLAY_PRODUCTION_READ_ONLY || "").trim() !== "1") throw fail("OroPlay production read-only guard is required.");
  if (String(environment.OROPLAY_PRODUCTION_READ_ONLY_ACK || "").trim() !== REQUIRED_ACK) throw fail("OroPlay production read-only acknowledgement is required.");
  if (normalizeBaseUrl(environment.OROPLAY_BASE_URL) !== EXPECTED_BASE_URL) throw fail("OroPlay production read-only endpoint is not configured.");
  if (String(environment.OROPLAY_CLIENT_ID || "").trim() !== EXPECTED_CLIENT_ID) throw fail("OroPlay production read-only client is not configured.");
  if (String(environment.NODE_ENV || "").trim().toLowerCase() !== "production" || String(environment.APP_ENV || "").trim().toLowerCase() !== "production-read-only-catalog") throw fail("OroPlay production read-only runtime mode is not configured.");
  for (const key of ["OROPLAY_LAUNCH_ENABLED", "OROPLAY_GAME_LAUNCH_ENABLED", "OROPLAY_PUBLIC_LAUNCH_ENABLED"]) {
    if (["1", "true", "yes", "on", "enabled"].includes(String(environment[key] || "").trim().toLowerCase())) throw fail("OroPlay production read-only catalog cannot enable game launch.");
  }
  if (!String(environment.OROPLAY_CLIENT_SECRET || "").trim()) throw fail("OroPlay production read-only credential is not configured.");
}
function unwrapList(payload) { if (Array.isArray(payload)) return payload; if (!payload || typeof payload !== "object") return []; for (const key of ["data", "message", "items", "list", "rows", "games", "vendors"]) { const value = payload[key]; if (Array.isArray(value)) return value; if (value && typeof value === "object") { const nested = unwrapList(value); if (nested.length) return nested; } } return []; }
function first(...values) { return values.find((value) => value !== undefined && value !== null && value !== ""); }
function mapCatalogGame(game, vendor) { const status = String(first(game.status, game.state, game.gameStatus, "") || ""); return { vendorCode: String(first(game.vendorCode, game.vendor_code, game.providerCode, game.vendor, vendor.code, "") || ""), gameCode: String(first(game.gameCode, game.game_code, game.code, game.id, "") || ""), gameName: String(first(game.gameName, game.game_name, game.name, game.title, game.code, "") || ""), provider: String(first(vendor.name, vendor.vendorName, vendor.code, "") || ""), thumbnail: String(first(game.thumbnail, game.thumbnailUrl, game.thumbnail_url, game.imageUrl, game.image_url, game.image, game.icon, "") || ""), category: String(first(game.category, game.gameType, game.game_type, game.type, "other") || "other"), isNew: Boolean(first(game.isNew, game.is_new, game.new, false)), underMaintenance: game.launchable === false || game.enabled === false || /maintenance|disabled|inactive|closed/i.test(status), catalogMode: "production-read-only" }; }

class OroplayProductionReadOnlyCatalogAdapter {
  constructor({ environment = process.env, fetchImpl = global.fetch, now = () => Date.now() } = {}) { assertProductionReadOnlyConfiguration(environment); if (typeof fetchImpl !== "function") throw fail("OroPlay production read-only fetch is unavailable."); this.environment = environment; this.fetchImpl = fetchImpl; this.now = now; this.tokenCache = null; this.catalogCache = null; this.tokenPromise = null; this.tokenCooldownUntil = 0; }
  async request(operation, { token, body } = {}) {
    const definition = ALLOWED_OPERATIONS[operation];
    if (!definition) throw fail("OroPlay production read-only operation is not allowed.", 403);
    const headers = { Accept: "application/json", "Content-Type": "application/json", "X-Client-Id": this.environment.OROPLAY_CLIENT_ID, "X-Client-Secret": this.environment.OROPLAY_CLIENT_SECRET };
    if (token) headers.Authorization = `Bearer ${token}`;
    const response = await this.fetchImpl(`${EXPECTED_BASE_URL}/${definition.path}`, { method: definition.method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    if (!response || !response.ok) {
      const error = fail("OroPlay production read-only catalog is temporarily unavailable.", 502);
      error.providerStatus = response ? response.status : 0;
      error.retryAfterMs = response && response.status === 429
        ? retryAfterMs(response.headers && response.headers.get("retry-after"), this.now())
        : 0;
      throw error;
    }
    return response.json();
  }
  async token() {
    if (this.tokenCache && this.tokenCache.expiresAt > this.now()) return this.tokenCache.value;
    if (this.tokenCooldownUntil > this.now()) {
      const seconds = Math.ceil((this.tokenCooldownUntil - this.now()) / 1000);
      throw fail(`OroPlay production read-only token retry is delayed for ${seconds} seconds.`, 503);
    }
    if (this.tokenPromise) return this.tokenPromise;
    this.tokenPromise = (async () => {
      try {
        const payload = await this.request("token", { body: { clientId: this.environment.OROPLAY_CLIENT_ID, clientSecret: this.environment.OROPLAY_CLIENT_SECRET } });
        const value = String(first(payload && payload.accessToken, payload && payload.access_token, payload && payload.token, payload && payload.data && payload.data.accessToken, payload && payload.data && payload.data.token, "") || "");
        if (!value) throw fail("OroPlay production read-only catalog token is unavailable.", 502);
        this.tokenCache = { value, expiresAt: this.now() + CACHE_TTL_MS };
        return value;
      } catch (error) {
        if (error && error.providerStatus === 429) {
          this.tokenCooldownUntil = this.now() + (error.retryAfterMs || RATE_LIMIT_FALLBACK_MS);
        }
        throw error;
      } finally {
        this.tokenPromise = null;
      }
    })();
    return this.tokenPromise;
  }
  async listCatalog() { if (this.catalogCache && this.catalogCache.expiresAt > this.now()) return this.catalogCache.value; const token = await this.token(); const vendors = unwrapList(await this.request("vendors", { token })); const pgVendor = vendors.find((vendor) => /pg\s*soft/i.test(String(vendor.name || vendor.vendorName || ""))) || vendors.find((vendor) => /^pg$/i.test(String(vendor.code || vendor.vendorCode || ""))); if (!pgVendor) throw fail("OroPlay production read-only catalog vendor is unavailable.", 502); const vendorCode = String(first(pgVendor.code, pgVendor.vendorCode, "") || ""); const games = unwrapList(await this.request("games", { token, body: { vendorCode, language: "en" } })); const value = games.map((game) => mapCatalogGame(game, { ...pgVendor, code: vendorCode })).filter((game) => game.vendorCode && game.gameCode); if (!value.length) throw fail("OroPlay production read-only catalog is empty.", 502); this.catalogCache = { value, expiresAt: this.now() + CACHE_TTL_MS }; return value; }
}

module.exports = OroplayProductionReadOnlyCatalogAdapter;
module.exports.ALLOWED_OPERATIONS = ALLOWED_OPERATIONS;
module.exports.EXPECTED_BASE_URL = EXPECTED_BASE_URL;
module.exports.REQUIRED_ACK = REQUIRED_ACK;
module.exports.assertProductionReadOnlyConfiguration = assertProductionReadOnlyConfiguration;
module.exports.isProductionReadOnlyRequested = isProductionReadOnlyRequested;
module.exports.normalizeBaseUrl = normalizeBaseUrl;
