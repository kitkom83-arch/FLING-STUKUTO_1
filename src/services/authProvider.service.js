"use strict";

const prisma = require("../config/prisma");
const secretStore = require("../security/secretStore.service");

// Per-tenant auth provider configuration service. Manages non-secret public
// config + encrypted secrets + lifecycle status. Secrets are NEVER returned in
// plaintext to callers — only a masked hint and a "hasSecret" flag.

// Auth/login providers + external service providers that also use per-tenant
// encrypted credentials. easyslip/slipok are PAYMENT slip-verification providers
// (deposit auto-approval); truemoney is a TrueMoney Wallet (TMNOne) provider
// for reconciling incoming wallet transfers. All reuse the same generic
// config+secret storage.
const PROVIDERS = ["telegram", "google", "line", "twilio", "easyslip", "slipok", "truemoney", "truemoney_webhook", "omise"];
const STATUSES = ["DRAFT", "CONFIGURED", "TESTED", "ACTIVE", "ERROR", "DISABLED"];

// Which public (non-secret) fields each provider accepts. Anything not listed is
// dropped so a secret can never sneak into publicConfigJson.
const PUBLIC_FIELDS = {
  telegram: ["botUsername", "clientId", "callbackUrl", "allowedUrl", "recoveryEnabled"],
  google: ["clientId", "authorizedOrigin", "callbackUrl", "oneTap", "showButton"],
  line: ["channelId", "callbackUrl", "requestEmail", "usePkce"],
  twilio: ["accountSid", "apiKeySid", "verifyServiceSid", "country", "language"],
  // Slip verification (deposit): apiBaseUrl optional (adapter has a default),
  // receiverAccounts = allowlist of our own bank accounts the slip must pay to,
  // maxSlipAgeMinutes = reject slips older than this. Secret = API key/token.
  easyslip: ["apiBaseUrl", "receiverAccounts", "maxSlipAgeMinutes"],
  slipok: ["apiBaseUrl", "branchId", "receiverAccounts", "maxSlipAgeMinutes"],
  // TrueMoney Wallet (TMNOne). Non-secret: keyId, mobile number, tmn_id,
  // device_id, login_token (a device binding token — not a password), plus a
  // match window. The 6-digit PIN is the SECRET (stored encrypted).
  truemoney: ["keyId", "mobile", "tmnId", "deviceId", "loginToken", "matchWindowMinutes"],
  // TrueMoney Webhook API (truemoneyservices.com). TrueMoney pushes a signed JWT
  // per incoming transfer to our webhook URL. Non-secret: mobile (our wallet),
  // balanceApiUrl + balanceToken (optional, for balance checks), matchWindow,
  // eventTypes (allowlist). The SECRET = the JWT webhook signing secret.
  truemoney_webhook: ["mobile", "balanceApiUrl", "balanceToken", "matchWindowMinutes", "eventTypes"],
  // Omise / Opn Payments (PromptPay QR gateway). Non-secret: publicKey (client
  // source creation), qrExpiryMinutes. SECRET = the Omise SECRET key (skey_...).
  omise: ["publicKey", "qrExpiryMinutes"],
};

// Required public fields + whether a secret is required before activation.
const ACTIVATION_REQUIREMENTS = {
  telegram: { fields: ["botUsername", "clientId", "callbackUrl"], needsSecret: true },
  google: { fields: ["clientId"], needsSecret: false },
  line: { fields: ["channelId", "callbackUrl"], needsSecret: true },
  twilio: { fields: ["accountSid", "verifyServiceSid"], needsSecret: true },
  easyslip: { fields: [], needsSecret: true }, // only the API key is strictly required
  slipok: { fields: ["branchId"], needsSecret: true },
  truemoney: { fields: ["keyId", "mobile", "tmnId", "loginToken"], needsSecret: true }, // PIN is the secret
  truemoney_webhook: { fields: [], needsSecret: true }, // only the JWT webhook secret is required
  omise: { fields: [], needsSecret: true }, // only the Omise secret key is strictly required
};

function assertProvider(provider) {
  const p = String(provider || "").toLowerCase();
  if (!PROVIDERS.includes(p)) {
    const err = new Error(`Unknown provider: ${provider}`);
    err.statusCode = 404;
    throw err;
  }
  return p;
}

function pickPublicFields(provider, input = {}) {
  const allowed = PUBLIC_FIELDS[provider] || [];
  const out = {};
  for (const key of allowed) {
    if (input[key] !== undefined) out[key] = input[key];
  }
  return out;
}

async function ensureConfig(siteId, provider) {
  let row = await prisma.authProviderConfig.findUnique({
    where: { siteId_provider: { siteId, provider } },
  });
  if (!row) {
    row = await prisma.authProviderConfig.create({
      data: { siteId, provider, status: "DRAFT", publicConfigJson: {} },
    });
  }
  return row;
}

async function secretMeta(siteId, provider) {
  const s = await prisma.authProviderSecret.findUnique({
    where: { siteId_provider: { siteId, provider } },
  });
  return { hasSecret: Boolean(s), maskHint: s ? s.maskHint : null };
}

// Public-safe view of a provider config (NO secret material).
async function serialize(row) {
  const meta = await secretMeta(row.siteId, row.provider);
  return {
    provider: row.provider,
    environment: row.environment,
    status: row.status,
    publicConfig: row.publicConfigJson || {},
    hasSecret: meta.hasSecret,
    secretHint: meta.maskHint,
    lastTestedAt: row.lastTestedAt,
    lastTestStatus: row.lastTestStatus,
    lastTestError: row.lastTestError,
    activatedAt: row.activatedAt,
    updatedAt: row.updatedAt,
  };
}

async function getConfig(siteId, provider) {
  provider = assertProvider(provider);
  const row = await ensureConfig(siteId, provider);
  return serialize(row);
}

async function listConfigs(siteId) {
  const out = [];
  for (const provider of PROVIDERS) {
    const row = await ensureConfig(siteId, provider);
    out.push(await serialize(row));
  }
  return out;
}

// Update non-secret public config. Changing config resets status back to
// CONFIGURED (must be re-tested before it can be ACTIVE again).
async function setConfig(siteId, provider, { environment, publicConfig } = {}) {
  provider = assertProvider(provider);
  const row = await ensureConfig(siteId, provider);
  const nextPublic = { ...(row.publicConfigJson || {}), ...pickPublicFields(provider, publicConfig || {}) };
  const data = {
    publicConfigJson: nextPublic,
    status: row.status === "ACTIVE" ? "CONFIGURED" : row.status === "DRAFT" ? "CONFIGURED" : row.status,
  };
  if (environment && ["test", "live"].includes(String(environment))) data.environment = environment;
  const updated = await prisma.authProviderConfig.update({
    where: { siteId_provider: { siteId, provider } },
    data,
  });
  return serialize(updated);
}

// Store (encrypt) a provider secret. Setting a new secret invalidates prior
// test results (status -> CONFIGURED).
async function setSecret(siteId, provider, plaintext, updatedBy = null) {
  provider = assertProvider(provider);
  const clean = String(plaintext || "").trim();
  if (!clean) {
    const err = new Error("Secret value is required");
    err.statusCode = 400;
    throw err;
  }
  await ensureConfig(siteId, provider);
  const box = secretStore.encrypt(clean);
  const maskHint = secretStore.maskSecret(clean);
  await prisma.authProviderSecret.upsert({
    where: { siteId_provider: { siteId, provider } },
    update: { ...box, maskHint, updatedBy },
    create: { siteId, provider, ...box, maskHint, updatedBy },
  });
  await prisma.authProviderConfig.update({
    where: { siteId_provider: { siteId, provider } },
    data: { status: "CONFIGURED" },
  });
  return getConfig(siteId, provider);
}

// Internal: fetch the decrypted secret (server-side only, for adapters/tests).
async function getSecret(siteId, provider) {
  provider = assertProvider(provider);
  const s = await prisma.authProviderSecret.findUnique({
    where: { siteId_provider: { siteId, provider } },
  });
  if (!s) return null;
  return secretStore.decrypt({ ciphertext: s.ciphertext, iv: s.iv, authTag: s.authTag });
}

// Record the outcome of a connection test.
async function markTested(siteId, provider, { pass, error } = {}) {
  provider = assertProvider(provider);
  const updated = await prisma.authProviderConfig.update({
    where: { siteId_provider: { siteId, provider } },
    data: {
      lastTestedAt: new Date(),
      lastTestStatus: pass ? "PASS" : "FAIL",
      lastTestError: pass ? null : String(error || "").slice(0, 200),
      status: pass ? "TESTED" : "ERROR",
    },
  });
  return serialize(updated);
}

// Activate a provider. Only allowed when it has been TESTED with PASS, the
// required public fields are present, and (if needed) a secret is stored.
async function activate(siteId, provider) {
  provider = assertProvider(provider);
  const row = await ensureConfig(siteId, provider);
  const req = ACTIVATION_REQUIREMENTS[provider] || { fields: [], needsSecret: false };
  const pub = row.publicConfigJson || {};

  const missing = req.fields.filter((f) => !pub[f]);
  if (missing.length) {
    const err = new Error(`ยังกรอกข้อมูลไม่ครบ: ${missing.join(", ")}`);
    err.statusCode = 400;
    throw err;
  }
  if (req.needsSecret) {
    const meta = await secretMeta(siteId, provider);
    if (!meta.hasSecret) {
      const err = new Error("ยังไม่ได้ตั้งค่า secret");
      err.statusCode = 400;
      throw err;
    }
  }
  if (row.lastTestStatus !== "PASS") {
    const err = new Error("ต้องทดสอบการเชื่อมต่อให้ผ่านก่อนเปิดใช้งาน");
    err.statusCode = 400;
    throw err;
  }

  const updated = await prisma.authProviderConfig.update({
    where: { siteId_provider: { siteId, provider } },
    data: { status: "ACTIVE", activatedAt: new Date() },
  });
  return serialize(updated);
}

async function setStatus(siteId, provider, status) {
  provider = assertProvider(provider);
  const s = String(status || "").toUpperCase();
  if (!STATUSES.includes(s)) {
    const err = new Error(`Invalid status: ${status}`);
    err.statusCode = 400;
    throw err;
  }
  await ensureConfig(siteId, provider);
  const updated = await prisma.authProviderConfig.update({
    where: { siteId_provider: { siteId, provider } },
    data: { status: s, ...(s === "ACTIVE" ? { activatedAt: new Date() } : {}) },
  });
  return serialize(updated);
}

// Is this provider live for members? (status ACTIVE)
async function isActive(siteId, provider) {
  provider = assertProvider(provider);
  const row = await prisma.authProviderConfig.findUnique({
    where: { siteId_provider: { siteId, provider } },
  });
  return Boolean(row && row.status === "ACTIVE");
}

module.exports = {
  PROVIDERS,
  getConfig,
  listConfigs,
  setConfig,
  setSecret,
  getSecret,
  markTested,
  activate,
  setStatus,
  isActive,
};
