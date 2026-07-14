const { createOroplayTransferClient } = require("../../game-provider-oroplay/oroplayProductionTransferClient");

const CACHE_TTL_MS = 5 * 60 * 1000;
// Confirmed non-production OroPlay endpoint; compare normalized URL components exactly.
const ALLOWED_TEST_ENDPOINT = Object.freeze({ protocol: "https:", hostname: "bs.sxvwlkohlv.com", pathname: "/api/v2" });
const SAFE_NODE_ENVS = new Set(["development-local", "test"]);
const REQUIRED_APP_ENV = "local-test";
let cachedToken = null;
let cachedCatalog = null;

function isAllowedTestBaseUrl(value) {
  try {
    const parsed = new URL(String(value || "").trim());
    const pathname = parsed.pathname.replace(/\/+$/, "") || "/";
    return parsed.protocol === ALLOWED_TEST_ENDPOINT.protocol && parsed.hostname.toLowerCase() === ALLOWED_TEST_ENDPOINT.hostname && parsed.port === "" && pathname === ALLOWED_TEST_ENDPOINT.pathname;
  } catch (_error) {
    return false;
  }
}

function assertTestOnlyConfiguration(environment = process.env) {
  if (String(environment.OROPLAY_ENABLED || "").trim() !== "1" || String(environment.OROPLAY_MODE || "").trim().toLowerCase() !== "transfer") {
    const error = new Error("OroPlay Test catalog is not enabled");
    error.statusCode = 503;
    throw error;
  }
  if (!SAFE_NODE_ENVS.has(String(environment.NODE_ENV || "").trim().toLowerCase()) || String(environment.APP_ENV || "").trim().toLowerCase() !== REQUIRED_APP_ENV) {
    const error = new Error("OroPlay Test runtime mode is not configured");
    error.statusCode = 503;
    throw error;
  }
  if (!isAllowedTestBaseUrl(environment.OROPLAY_BASE_URL)) {
    const error = new Error("OroPlay Test endpoint is not configured");
    error.statusCode = 503;
    throw error;
  }
}

function providerFailure() {
  const error = new Error("OroPlay Test is temporarily unavailable");
  error.statusCode = 502;
  return error;
}

function toCatalogGame(game, vendor) {
  return {
    code: game.code,
    name: game.name || game.code,
    vendorCode: game.vendorCode || vendor.code,
    provider: vendor.name || vendor.code,
    thumbnail: game.thumbnail || "",
    category: game.category || game.gameType || "other",
    isNew: Boolean(game.isNew),
    underMaintenance: game.launchable === false || /maintenance|disabled|inactive|closed/i.test(game.status || ""),
    catalogMode: "oroplay-test",
  };
}

class OroplayTestGameProviderAdapter {
  constructor() {
    assertTestOnlyConfiguration();
    this.client = createOroplayTransferClient();
  }

  async token() {
    if (cachedToken && cachedToken.expiresAt > Date.now()) return cachedToken.value;
    try {
      const result = await this.client.createToken();
      cachedToken = { value: result.token, expiresAt: Date.now() + CACHE_TTL_MS };
      return cachedToken.value;
    } catch (_error) {
      throw providerFailure();
    }
  }

  async catalog() {
    if (cachedCatalog && cachedCatalog.expiresAt > Date.now()) return cachedCatalog.value;
    try {
      const token = await this.token();
      const vendors = await this.client.getVendorList(token);
      const vendor = vendors.vendors.find((item) => /pg\s*soft/i.test(item.name || "")) || vendors.vendors.find((item) => /^pg$/i.test(item.code));
      if (!vendor || vendor.enabled === false) throw new Error("PG Soft unavailable");
      const games = await this.client.getGameList(token, vendor.code);
      const value = games.games.map((game) => toCatalogGame(game, vendor));
      if (value.length === 0) throw new Error("PG Soft game list empty");
      cachedCatalog = { value, expiresAt: Date.now() + CACHE_TTL_MS };
      return value;
    } catch (_error) {
      throw providerFailure();
    }
  }

  async listCatalog() { return this.catalog(); }

  async launchGame(user, gameCode, vendorCode) {
    const game = (await this.catalog()).find((item) => item.code === gameCode && item.vendorCode === vendorCode);
    if (!game) {
      const error = new Error("Game is not available");
      error.statusCode = 404;
      throw error;
    }
    if (game.underMaintenance) {
      const error = new Error("Game is temporarily under maintenance");
      error.statusCode = 409;
      throw error;
    }
    try {
      const token = await this.token();
      const username = String(user.username || user.phone || user.id);
      const player = await this.client.createPlayer(token, { username });
      const launch = await this.client.launchGame(token, player, { vendorCode: game.vendorCode, code: game.code, name: game.name });
      if (!launch.launchUrl) throw new Error("Missing launch URL");
      return { launch_url: launch.launchUrl };
    } catch (_error) {
      throw providerFailure();
    }
  }
}

module.exports = OroplayTestGameProviderAdapter;
module.exports.ALLOWED_TEST_ENDPOINT = ALLOWED_TEST_ENDPOINT;
module.exports.isAllowedTestBaseUrl = isAllowedTestBaseUrl;
module.exports.assertTestOnlyConfiguration = assertTestOnlyConfiguration;
