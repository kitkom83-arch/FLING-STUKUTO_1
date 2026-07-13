"use strict";

const OroplayProductionReadOnlyCatalogAdapter = require("./OroplayProductionReadOnlyCatalogAdapter");

const EXPECTED_SITE_CODE = "PG77";
const EXPECTED_VENDOR_CODE = "slot-pgsoft";
const EXPECTED_GAME_CODE = "doomsday-rampg";
const EXPECTED_GAME_NAME = "Doomsday Rampage";
const REQUIRED_ACK = "I_ACKNOWLEDGE_ONE_TIME_NO_CREDIT_DOOMSDAY_RAMPAGE_CHECK";
const ALLOWED_OPERATIONS = Object.freeze([
  "POST auth/createtoken",
  "POST user/create",
  "POST game/launch-url",
]);

let launchState = "unused";

function enabled(value) {
  return String(value || "").trim() === "1";
}

function fail(message, statusCode) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function readConfiguration(environment = process.env) {
  OroplayProductionReadOnlyCatalogAdapter.assertProductionReadOnlyConfiguration(environment);

  if (!enabled(environment.OROPLAY_CONTROLLED_LAUNCH_CHECK_ENABLED)) {
    throw fail("Controlled launch check is disabled", 503);
  }
  if (String(environment.OROPLAY_CONTROLLED_LAUNCH_CHECK_ACK || "").trim() !== REQUIRED_ACK) {
    throw fail("Controlled launch check acknowledgement is invalid", 503);
  }
  if (String(environment.OROPLAY_CONTROLLED_LAUNCH_CHECK_VENDOR_CODE || "").trim() !== EXPECTED_VENDOR_CODE) {
    throw fail("Controlled launch vendor is invalid", 503);
  }
  if (String(environment.OROPLAY_CONTROLLED_LAUNCH_CHECK_GAME_CODE || "").trim() !== EXPECTED_GAME_CODE) {
    throw fail("Controlled launch game is invalid", 503);
  }

  const userCode = String(environment.OROPLAY_CONTROLLED_LAUNCH_CHECK_USER_CODE || "").trim();
  if (!/^[A-Za-z0-9_-]{8,40}$/.test(userCode)) {
    throw fail("Controlled launch user code is invalid", 503);
  }

  const expiresAt = Date.parse(String(environment.OROPLAY_CONTROLLED_LAUNCH_CHECK_EXPIRES_AT || "").trim());
  if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
    throw fail("Controlled launch check has expired", 503);
  }

  return {
    baseUrl: String(environment.OROPLAY_BASE_URL || "").trim().replace(/\/+$/, ""),
    clientId: String(environment.OROPLAY_CLIENT_ID || "").trim(),
    clientSecret: String(environment.OROPLAY_CLIENT_SECRET || "").trim(),
    userCode,
    expiresAt,
  };
}

function headers(configuration, token) {
  const value = {
    Accept: "application/json",
    "Content-Type": "application/json",
    "X-Client-Id": configuration.clientId,
    "X-Client-Secret": configuration.clientSecret,
  };
  if (token) value.Authorization = `Bearer ${token}`;
  return value;
}

async function post(configuration, path, token, body) {
  try {
    const response = await fetch(`${configuration.baseUrl}/${path}`, {
      method: "POST",
      headers: headers(configuration, token),
      body: JSON.stringify(body),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || payload.success === false) {
      throw fail(`Controlled launch ${path} failed with HTTP ${response.status}`, 502);
    }
    return payload;
  } catch (error) {
    if (error && error.statusCode) throw error;
    throw fail(`Controlled launch ${path} failed before an HTTP response`, 502);
  }
}

async function verifySelectedGame() {
  const games = await new OroplayProductionReadOnlyCatalogAdapter().listCatalog();
  const game = games.find(
    (item) => item.vendorCode === EXPECTED_VENDOR_CODE && item.gameCode === EXPECTED_GAME_CODE
  );
  if (!game || game.underMaintenance) {
    throw fail("Controlled launch game is unavailable", 409);
  }
  return game;
}

function launchUrlFrom(payload) {
  const value = String(payload.message || payload.launchUrl || payload.url || "").trim();
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "https:") throw new Error("not https");
    return parsed.toString();
  } catch (_error) {
    throw fail("Controlled launch provider returned an invalid URL", 502);
  }
}

class OroplayControlledLaunchCheckAdapter {
  static status() {
    try {
      const configuration = readConfiguration();
      return {
        enabled: launchState === "unused",
        gameCode: EXPECTED_GAME_CODE,
        gameName: EXPECTED_GAME_NAME,
        expiresAt: new Date(configuration.expiresAt).toISOString(),
      };
    } catch (_error) {
      return { enabled: false };
    }
  }

  static async launchOnce() {
    const configuration = readConfiguration();
    if (launchState !== "unused") {
      throw fail("Controlled launch check was already used or blocked", 409);
    }

    launchState = "in-progress";
    try {
      const game = await verifySelectedGame();
      const tokenResponse = await post(configuration, "auth/createtoken", null, {
        clientId: configuration.clientId,
        clientSecret: configuration.clientSecret,
      });
      const token = String(tokenResponse.token || "").trim();
      if (!token) throw fail("Controlled launch token was not returned", 502);

      await post(configuration, "user/create", token, { userCode: configuration.userCode });
      const launchResponse = await post(configuration, "game/launch-url", token, {
        vendorCode: game.vendorCode,
        gameCode: game.gameCode,
        userCode: configuration.userCode,
        language: "en",
      });

      launchState = "used";
      return {
        launchUrl: launchUrlFrom(launchResponse),
        gameCode: EXPECTED_GAME_CODE,
        gameName: EXPECTED_GAME_NAME,
      };
    } catch (error) {
      launchState = "blocked";
      throw error;
    }
  }
}

module.exports = OroplayControlledLaunchCheckAdapter;
module.exports.EXPECTED_SITE_CODE = EXPECTED_SITE_CODE;
module.exports.EXPECTED_VENDOR_CODE = EXPECTED_VENDOR_CODE;
module.exports.EXPECTED_GAME_CODE = EXPECTED_GAME_CODE;
module.exports.REQUIRED_ACK = REQUIRED_ACK;
module.exports.ALLOWED_OPERATIONS = ALLOWED_OPERATIONS;