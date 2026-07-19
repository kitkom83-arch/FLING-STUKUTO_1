"use strict";

const { normalizeTransferAmount } = require("./oroplayTransferIdentity");
const { OROPLAY_PROVIDER_ORDER_NO_PATTERN } = require("./oroplayTransferPersistence.constants");

const ENDPOINTS = Object.freeze({
  createToken: "auth/createtoken",
  createUser: "user/create",
  userBalance: "user/balance",
  deposit: "user/deposit",
  withdraw: "user/withdraw",
  withdrawAll: "user/withdraw-all",
  balanceHistory: "user/balance-history",
  launchGame: "game/launch-url",
});

const MUTATION_OPERATIONS = new Set(["createUser", "deposit", "withdraw", "withdrawAll", "launchGame"]);
const SAFE_READ_RETRIES = Object.freeze({ userBalance: 1 });
const MAX_RESPONSE_BYTES = 256 * 1024;
const DEFAULT_TIMEOUT_MS = 10 * 1000;
const SAFE_IDENTIFIER = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

class OroplayTransferError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = "OroplayTransferError";
    this.operation = options.operation || null;
    this.classification = options.classification || "terminal";
    this.httpStatus = options.httpStatus || null;
    this.code = options.code || "oroplay_transfer_error";
  }
}

function requireText(name, value) {
  if (typeof value !== "string" || !value.trim()) {
    throw new OroplayTransferError(`${name} is required.`, { code: "invalid_request" });
  }
  return value.trim();
}

function requireIdentifier(name, value) {
  const normalized = requireText(name, value);
  if (!SAFE_IDENTIFIER.test(normalized)) {
    throw new OroplayTransferError(`${name} is invalid.`, { code: "invalid_request" });
  }
  return normalized;
}

function userCode(value) {
  if (typeof value === "string") return requireIdentifier("userCode", value);
  return requireIdentifier("userCode", value && (value.userCode || value.username));
}

function requireProviderOrderNo(value) {
  const normalized = requireIdentifier("providerOrderNo", value);
  if (!OROPLAY_PROVIDER_ORDER_NO_PATTERN.test(normalized)) {
    throw new OroplayTransferError("providerOrderNo is invalid.", { code: "invalid_request" });
  }
  return normalized;
}

function normalizeBaseUrl(value) {
  const raw = requireText("OroPlay base URL", value).replace(/\/+$/, "");
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    throw new OroplayTransferError("OroPlay base URL is invalid.", { code: "invalid_configuration" });
  }
  if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new OroplayTransferError("OroPlay base URL must be a credential-free HTTPS origin.", {
      code: "invalid_configuration",
    });
  }
  return raw;
}

function buildConfig(overrides = {}) {
  const timeoutMs = Number(overrides.timeoutMs || process.env.OROPLAY_TIMEOUT_MS || DEFAULT_TIMEOUT_MS);
  const maxResponseBytes = Number(overrides.maxResponseBytes || MAX_RESPONSE_BYTES);
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 60_000) {
    throw new OroplayTransferError("OroPlay timeout is invalid.", { code: "invalid_configuration" });
  }
  if (!Number.isSafeInteger(maxResponseBytes) || maxResponseBytes < 1 || maxResponseBytes > MAX_RESPONSE_BYTES) {
    throw new OroplayTransferError("OroPlay response-size limit is invalid.", { code: "invalid_configuration" });
  }
  return Object.freeze({
    baseUrl: normalizeBaseUrl(overrides.baseUrl || process.env.OROPLAY_BASE_URL),
    clientId: requireText("OroPlay client ID", overrides.clientId || process.env.OROPLAY_CLIENT_ID),
    clientSecret: requireText("OroPlay client secret", overrides.clientSecret || process.env.OROPLAY_CLIENT_SECRET),
    timeoutMs,
    maxResponseBytes,
  });
}

function buildHeaders(config, token) {
  const headers = {
    Accept: "application/json",
    "Content-Type": "application/json",
    "X-Client-Id": config.clientId,
    "X-Client-Secret": config.clientSecret,
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

async function readBoundedText(response, maxBytes) {
  const declaredLength = Number(response.headers && response.headers.get && response.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    throw new OroplayTransferError("OroPlay response exceeded the configured size limit.", {
      code: "response_too_large",
    });
  }

  if (!response.body || typeof response.body.getReader !== "function") {
    const text = await response.text();
    if (Buffer.byteLength(text, "utf8") > maxBytes) {
      throw new OroplayTransferError("OroPlay response exceeded the configured size limit.", {
        code: "response_too_large",
      });
    }
    return text;
  }

  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new OroplayTransferError("OroPlay response exceeded the configured size limit.", {
        code: "response_too_large",
      });
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks, total).toString("utf8");
}

function parseResponse(text, operation) {
  if (!text) {
    throw new OroplayTransferError("OroPlay returned an empty response.", {
      operation,
      code: "invalid_response",
    });
  }
  try {
    const payload = JSON.parse(text);
    if (!payload || Object.getPrototypeOf(payload) !== Object.prototype) throw new Error("not an object");
    return payload;
  } catch {
    throw new OroplayTransferError("OroPlay returned invalid JSON.", {
      operation,
      code: "invalid_response",
    });
  }
}

function responseValue(payload, key) {
  if (Object.prototype.hasOwnProperty.call(payload, key)) return payload[key];
  if (payload.data && Object.getPrototypeOf(payload.data) === Object.prototype &&
      Object.prototype.hasOwnProperty.call(payload.data, key)) {
    return payload.data[key];
  }
  return undefined;
}

function assertProviderDidNotReject(operation, payload) {
  const errorCode = responseValue(payload, "errorCode");
  if (
    responseValue(payload, "success") === false ||
    (errorCode !== undefined && errorCode !== null && errorCode !== 0 && errorCode !== "0")
  ) {
    throw new OroplayTransferError("OroPlay rejected the request.", {
      operation,
      code: "provider_rejected",
    });
  }
}

function exactProviderDecimal(value, operation) {
  if (typeof value !== "string" && typeof value !== "number") {
    throw new OroplayTransferError("OroPlay response balance is invalid.", {
      operation,
      code: "invalid_response",
    });
  }
  const text = String(value);
  if (!/^-?(0|[1-9]\d{0,15})(?:\.\d{1,2})?$/.test(text)) {
    throw new OroplayTransferError("OroPlay response balance is invalid.", {
      operation,
      code: "invalid_response",
    });
  }
  const [whole, fraction = ""] = text.split(".");
  return `${whole}.${fraction.padEnd(2, "0")}`;
}

function validateResponse(operation, payload) {
  assertProviderDidNotReject(operation, payload);
  if (operation === "createToken") {
    return Object.freeze({ token: requireText("OroPlay response token", responseValue(payload, "token")) });
  }
  if (operation === "createUser") {
    const acknowledged = responseValue(payload, "success");
    if (acknowledged !== true) {
      throw new OroplayTransferError("OroPlay user creation response is not authoritative.", {
        operation,
        code: "invalid_response",
      });
    }
    return Object.freeze({ acknowledged: true });
  }
  if (operation === "userBalance" || operation === "deposit") {
    return Object.freeze({ balance: exactProviderDecimal(responseValue(payload, "balance"), operation) });
  }
  if (operation === "withdraw" || operation === "withdrawAll") {
    const success = responseValue(payload, "success");
    if (success !== true) {
      throw new OroplayTransferError("OroPlay transfer response is not authoritative.", {
        operation,
        code: "invalid_response",
      });
    }
    return Object.freeze({ acknowledged: true });
  }
  if (operation === "balanceHistory") {
    const history = responseValue(payload, "history");
    if (!Array.isArray(history)) {
      throw new OroplayTransferError("OroPlay response is missing balance history.", {
        operation,
        code: "invalid_response",
      });
    }
    return Object.freeze({ history });
  }
  if (operation === "launchGame") {
    const launchUrl = requireText("OroPlay launch URL", responseValue(payload, "launchUrl"));
    let parsed;
    try {
      parsed = new URL(launchUrl);
    } catch {
      throw new OroplayTransferError("OroPlay launch URL is invalid.", { operation, code: "invalid_response" });
    }
    if (parsed.protocol !== "https:") {
      throw new OroplayTransferError("OroPlay launch URL is invalid.", { operation, code: "invalid_response" });
    }
    return Object.freeze({ launchUrl });
  }
  throw new OroplayTransferError("Unsupported OroPlay operation.", { operation, code: "invalid_request" });
}

async function defaultTransport(url, options) {
  return fetch(url, options);
}

class OroplayProductionTransferClient {
  constructor(options = {}) {
    this.config = buildConfig(options);
    this.transport = options.transport || defaultTransport;
    if (typeof this.transport !== "function") {
      throw new OroplayTransferError("OroPlay transport must be a function.", { code: "invalid_configuration" });
    }
  }

  async request(operation, { token, query, body } = {}) {
    const endpoint = ENDPOINTS[operation];
    if (!endpoint) throw new OroplayTransferError("Unsupported OroPlay operation.", { operation });
    const url = new URL(`${this.config.baseUrl}/${endpoint}`);
    for (const [key, value] of Object.entries(query || {})) url.searchParams.set(key, String(value));
    const mutation = MUTATION_OPERATIONS.has(operation);
    const maxRetries = SAFE_READ_RETRIES[operation] || 0;

    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), this.config.timeoutMs);
      try {
        const response = await this.transport(url.toString(), {
          method: body === undefined ? "GET" : "POST",
          headers: buildHeaders(this.config, token),
          body: body === undefined ? undefined : JSON.stringify(body),
          signal: controller.signal,
        });
        if (!response || typeof response.ok !== "boolean" || !Number.isSafeInteger(response.status)) {
          throw new TypeError("invalid transport response");
        }
        if (!response.ok) {
          throw new OroplayTransferError("OroPlay rejected the request.", {
            operation,
            classification: "terminal",
            httpStatus: response.status,
            code: "provider_http_error",
          });
        }
        const text = await readBoundedText(response, this.config.maxResponseBytes);
        return Object.freeze({
          operation,
          endpoint,
          httpStatus: response.status,
          ...validateResponse(operation, parseResponse(text, operation)),
        });
      } catch (error) {
        if (error instanceof OroplayTransferError) {
          if (!mutation || error.classification === "unknown_outcome" ||
              error.code === "provider_rejected") {
            throw error;
          }
          throw new OroplayTransferError("OroPlay mutation response was not authoritative.", {
            operation,
            classification: "unknown_outcome",
            httpStatus: error.httpStatus,
            code: error.code,
          });
        }
        const timedOut = controller.signal.aborted || (error && error.name === "AbortError");
        if (!mutation && attempt < maxRetries) continue;
        throw new OroplayTransferError(
          timedOut ? "OroPlay request timed out." : "OroPlay transport failed.",
          {
            operation,
            classification: mutation ? "unknown_outcome" : "retryable_read_only",
            code: timedOut ? "timeout" : "transport_error",
          }
        );
      } finally {
        clearTimeout(timeout);
      }
    }
    throw new OroplayTransferError("OroPlay request failed.", { operation });
  }

  createToken() {
    return this.request("createToken", {
      body: { clientId: this.config.clientId, clientSecret: this.config.clientSecret },
    });
  }

  createUser(token, user) {
    return this.request("createUser", {
      token: requireText("token", token),
      body: { userCode: userCode(user) },
    });
  }

  createPlayer(token, player) {
    return this.createUser(token, player);
  }

  getUserBalance(token, user) {
    return this.request("userBalance", {
      token: requireText("token", token),
      query: { userCode: userCode(user) },
    });
  }

  deposit(token, user, amount, providerOrderNo) {
    return this.request("deposit", {
      token: requireText("token", token),
      body: {
        userCode: userCode(user),
        amount: normalizeTransferAmount(amount).toFixed(2),
        orderNo: requireProviderOrderNo(providerOrderNo),
      },
    });
  }

  depositToPlayer(token, player, amount, providerOrderNo) {
    return this.deposit(token, player, amount, providerOrderNo);
  }

  withdraw(token, user, amount, providerOrderNo) {
    return this.request("withdraw", {
      token: requireText("token", token),
      body: {
        userCode: userCode(user),
        amount: normalizeTransferAmount(amount).toFixed(2),
        orderNo: requireProviderOrderNo(providerOrderNo),
      },
    });
  }

  withdrawAll(token, user, providerOrderNo) {
    return this.request("withdrawAll", {
      token: requireText("token", token),
      body: { userCode: userCode(user), orderNo: requireProviderOrderNo(providerOrderNo) },
    });
  }

  getBalanceHistory(token, user) {
    return this.request("balanceHistory", {
      token: requireText("token", token),
      query: { userCode: userCode(user) },
    });
  }

  launchGame(token, user, game) {
    return this.request("launchGame", {
      token: requireText("token", token),
      body: {
        userCode: userCode(user),
        vendorCode: requireIdentifier("vendorCode", game && game.vendorCode),
        gameCode: requireIdentifier("gameCode", game && (game.gameCode || game.code)),
        language: requireIdentifier("language", (game && game.language) || "en"),
      },
    });
  }

  getAgentBalance() {
    throw new OroplayTransferError("Agent balance is outside the approved transfer-client contract.");
  }

  getVendorList() {
    throw new OroplayTransferError("Vendor catalog is outside the approved transfer-client contract.");
  }

  getGameList() {
    throw new OroplayTransferError("Game catalog is outside the approved transfer-client contract.");
  }

  getBettingHistory() {
    throw new OroplayTransferError("Betting history is outside the approved transfer-client contract.");
  }
}

function createOroplayTransferClient(options) {
  return new OroplayProductionTransferClient(options);
}

function maskSecret() {
  return "[redacted]";
}

function maskToken() {
  return "[redacted]";
}

module.exports = {
  ENDPOINTS,
  MAX_RESPONSE_BYTES,
  OroplayProductionTransferClient,
  OroplayTransferError,
  createOroplayTransferClient,
  maskSecret,
  maskToken,
};
