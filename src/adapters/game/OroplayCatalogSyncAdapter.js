"use strict";

// OroplayCatalogSyncAdapter
// -------------------------
// READ-ONLY OroPlay catalog fetch used by the admin "Sync games from OroPlay"
// action. It pulls the vendor list and each vendor's game list, then returns a
// normalized array the sync service can upsert into the local DB.
//
// SAFETY (matches OroPlay integration boundary):
// - Disabled by default. Requires OROPLAY_ENABLED=1 + transfer mode + explicit
//   read-only acknowledgement + production runtime + production base URL/client
//   + client secret, exactly like OroplayProductionReadOnlyCatalogAdapter.
// - Performs ONLY read-only operations: auth/createtoken, vendors/list,
//   games/list. It NEVER calls create-user, deposit, withdraw, launch, or any
//   money-affecting endpoint.
// - Intended to run only from the whitelisted VPS IP (23.100.88.80). From a
//   local/dev machine the OroPlay API will reject the call; this adapter simply
//   surfaces that error instead of falling back to fake data.

const { getSharedOroplayTokenManager } = require("./OroplaySharedTokenManager");
const {
  assertProductionReadOnlyConfiguration,
  isProductionReadOnlyRequested,
  EXPECTED_BASE_URL,
} = require("./OroplayProductionReadOnlyCatalogAdapter");

const ALLOWED_OPERATIONS = Object.freeze({
  token: { method: "POST", path: "auth/createtoken" },
  vendors: { method: "GET", path: "vendors/list" },
  games: { method: "POST", path: "games/list" },
});

function fail(message, statusCode = 503) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function first(...values) {
  return values.find((value) => value !== undefined && value !== null && value !== "");
}

function unwrapList(payload) {
  if (Array.isArray(payload)) return payload;
  if (!payload || typeof payload !== "object") return [];
  for (const key of ["data", "message", "items", "list", "rows", "games", "vendors"]) {
    const value = payload[key];
    if (Array.isArray(value)) return value;
    if (value && typeof value === "object") {
      const nested = unwrapList(value);
      if (nested.length) return nested;
    }
  }
  return [];
}

function mapCategory(raw) {
  const value = String(raw || "").toLowerCase();
  if (/slot/.test(value)) return "slot";
  if (/live|casino|baccarat|roulette|dragon|blackjack/.test(value)) return "live";
  if (/fish/.test(value)) return "fishing";
  if (/card|poker|dummy|pokdeng/.test(value)) return "card";
  if (/lotto|lottery|keno|bingo/.test(value)) return "lotto";
  return "other";
}

function mapGame(game, vendor) {
  const status = String(first(game.status, game.state, game.gameStatus, "") || "");
  return {
    vendorCode: String(first(game.vendorCode, game.vendor_code, game.providerCode, vendor.code, "") || ""),
    vendorName: String(first(vendor.name, vendor.vendorName, vendor.code, "") || ""),
    gameCode: String(first(game.gameCode, game.game_code, game.code, game.id, "") || ""),
    gameName: String(first(game.gameName, game.game_name, game.name, game.title, game.code, "") || ""),
    category: mapCategory(first(game.category, game.gameType, game.game_type, game.type, "other")),
    underMaintenance:
      game.launchable === false ||
      game.enabled === false ||
      /maintenance|disabled|inactive|closed/i.test(status),
  };
}

class OroplayCatalogSyncAdapter {
  constructor({ environment = process.env, fetchImpl = global.fetch, now = () => Date.now() } = {}) {
    // Enforce the same strict, disabled-by-default production read-only guard.
    assertProductionReadOnlyConfiguration(environment);
    if (typeof fetchImpl !== "function") throw fail("OroPlay catalog sync fetch is unavailable.");
    this.environment = environment;
    this.fetchImpl = fetchImpl;
    this.now = now;
    this.tokenManager = getSharedOroplayTokenManager({ environment, fetchImpl, now });
  }

  static isEnabled(environment = process.env) {
    return (
      String(environment.OROPLAY_ENABLED || "").trim() === "1" &&
      String(environment.OROPLAY_MODE || "").trim().toLowerCase() === "transfer" &&
      isProductionReadOnlyRequested(environment)
    );
  }

  async request(operation, { token, body } = {}) {
    const definition = ALLOWED_OPERATIONS[operation];
    if (!definition) throw fail("OroPlay catalog sync operation is not allowed.", 403);
    const headers = {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-Client-Id": this.environment.OROPLAY_CLIENT_ID,
      "X-Client-Secret": this.environment.OROPLAY_CLIENT_SECRET,
    };
    if (token) headers.Authorization = `Bearer ${token}`;
    const response = await this.fetchImpl(`${EXPECTED_BASE_URL}/${definition.path}`, {
      method: definition.method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!response || !response.ok) {
      const error = fail("OroPlay catalog sync is temporarily unavailable.", 502);
      error.providerStatus = response ? response.status : 0;
      throw error;
    }
    return response.json();
  }

  async token() {
    return this.tokenManager.token();
  }

  // Fetch every vendor and its games, normalized for DB upsert.
  async fetchAllGames({ language = "en" } = {}) {
    const token = await this.token();
    const vendors = unwrapList(await this.request("vendors", { token }));
    if (!vendors.length) throw fail("OroPlay vendor list is empty.", 502);

    const out = [];
    for (const vendor of vendors) {
      const vendorCode = String(first(vendor.code, vendor.vendorCode, "") || "");
      if (!vendorCode) continue;
      let games = [];
      try {
        games = unwrapList(await this.request("games", { token, body: { vendorCode, language } }));
      } catch (_error) {
        // Skip a single failing vendor rather than aborting the whole sync.
        continue;
      }
      let added = 0;
      for (const game of games) {
        const mapped = mapGame(game, { ...vendor, code: vendorCode });
        if (mapped.vendorCode && mapped.gameCode) { out.push(mapped); added++; }
      }
      // Live-dealer / table vendors often return NO sub-games (they are a single
      // lobby). Add one launchable lobby entry so members can still enter them.
      if (added === 0) {
        const vendorName = String(first(vendor.name, vendor.vendorName, vendorCode) || "");
        out.push({
          vendorCode,
          vendorName,
          gameCode: `${vendorCode}-lobby`,
          gameName: `${vendorName} Live`,
          category: mapCategory(first(vendor.category, vendor.type, vendorCode, "live")),
          underMaintenance: false,
        });
      }
    }
    if (!out.length) throw fail("OroPlay catalog returned no games.", 502);
    return out;
  }
}

module.exports = OroplayCatalogSyncAdapter;
