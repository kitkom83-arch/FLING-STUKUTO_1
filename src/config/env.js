const dotenv = require("dotenv");
const path = require("path");

dotenv.config();

function optionalEnv(name) {
  const value = process.env[name];
  return typeof value === "string" && value.trim() ? value.trim() : "";
}

function modeEnv(name) {
  return optionalEnv(name) || "mock";
}

function parseProductionOrigins(name, value) {
  const origins = String(value || "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  if (!origins.length || new Set(origins).size !== origins.length) {
    throw new Error(`${name} must contain a non-empty, duplicate-free origin list`);
  }
  for (const origin of origins) {
    let parsed;
    try {
      parsed = new URL(origin);
    } catch (_error) {
      throw new Error(`${name} must contain valid origins`);
    }
    if (
      parsed.protocol !== "https:" ||
      parsed.username ||
      parsed.password ||
      parsed.pathname !== "/" ||
      parsed.search ||
      parsed.hash ||
      parsed.origin !== origin ||
      parsed.hostname === "staging-api.bn9.one"
    ) {
      throw new Error(`${name} must contain normalized HTTPS origins without paths`);
    }
  }
  return origins;
}

const defaultDevCorsOrigins = [
  "http://localhost:3000",
  "http://localhost:4000",
  "http://localhost:5173",
  "http://127.0.0.1:3000",
  "http://127.0.0.1:4000",
  "http://127.0.0.1:5173",
  "https://your-netlify-site.netlify.app",
];

const nodeEnv = process.env.NODE_ENV || "development";
function positiveIntegerEnv(name, fallback) {
  const raw = optionalEnv(name);
  const value = Number(raw || (nodeEnv === "production" ? NaN : fallback));
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${name} must be an explicit positive integer${nodeEnv === "production" ? " in production" : ""}`);
  }
  return value;
}
const legacyJwtSecret = process.env.JWT_SECRET || "development-only-change-me";
const telemetryServiceName = optionalEnv("TELEMETRY_SERVICE_NAME") || (nodeEnv === "production" ? "" : "pg77-local-api");
const trustProxyMode = optionalEnv("TRUST_PROXY_MODE") || (nodeEnv === "production" ? "" : "disabled");
const appInstanceCount = Number(optionalEnv("APP_INSTANCE_COUNT") || (nodeEnv === "production" ? NaN : 1));

const env = {
  nodeEnv,
  appEnv: optionalEnv("APP_ENV"),
  isProduction: nodeEnv === "production",
  port: Number(process.env.PORT || 4000),
  databaseUrl: process.env.DATABASE_URL,
  productionDatabaseHost: optionalEnv("PRODUCTION_DATABASE_HOST"),
  jwtSecret: legacyJwtSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "7d",
  memberJwt: {
    secret: process.env.MEMBER_JWT_SECRET || legacyJwtSecret,
    expiresIn: process.env.MEMBER_JWT_EXPIRES_IN || process.env.JWT_EXPIRES_IN || "15m",
    issuer: optionalEnv("MEMBER_JWT_ISSUER") || "pg77-second",
    audience: optionalEnv("MEMBER_JWT_AUDIENCE") || "pg77-second-members",
    algorithm: "HS256",
  },
  adminJwt: {
    secret: process.env.ADMIN_JWT_SECRET || legacyJwtSecret,
    expiresIn: process.env.ADMIN_JWT_EXPIRES_IN || process.env.JWT_EXPIRES_IN || "10m",
    issuer: optionalEnv("ADMIN_JWT_ISSUER") || "pg77-second",
    audience: optionalEnv("ADMIN_JWT_AUDIENCE") || "pg77-second-admins",
    algorithm: "HS256",
  },
  publicApiBaseUrl: optionalEnv("PUBLIC_API_BASE_URL") || "http://localhost:4000",
  corsOrigins: (process.env.CORS_ORIGIN || defaultDevCorsOrigins.join(","))
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
  approvedCorsOrigins: optionalEnv("PRODUCTION_CORS_ORIGINS"),
  corsCredentials: optionalEnv("CORS_CREDENTIALS") === "true",
  telemetry: {
    serviceName: telemetryServiceName,
  },
  trustProxyMode,
  trustProxy: trustProxyMode === "loopback" ? "loopback" : false,
  rateLimit: {
    store: optionalEnv("RATE_LIMIT_STORE") || (nodeEnv === "production" ? "" : "memory"),
    appInstanceCount,
  },
  auth: {
    maxFailedAttempts: positiveIntegerEnv("AUTH_MAX_FAILED_ATTEMPTS", 5),
    lockoutMinutes: positiveIntegerEnv("AUTH_LOCKOUT_MINUTES", 15),
  },
  runtimePaths: {
    state: optionalEnv("RUNTIME_STATE_DIR"),
    uploads: optionalEnv("UPLOAD_DIR"),
    temp: optionalEnv("RUNTIME_TEMP_DIR"),
    logs: optionalEnv("LOG_DIR"),
    backups: optionalEnv("BACKUP_DIR"),
  },
  gameProvider: {
    mode: modeEnv("GAME_PROVIDER_MODE"),
    apiBaseUrl: optionalEnv("GAME_PROVIDER_API_BASE_URL"),
    agentCode: optionalEnv("GAME_PROVIDER_AGENT_CODE"),
    apiKey: optionalEnv("GAME_PROVIDER_API_KEY"),
    secret: optionalEnv("GAME_PROVIDER_SECRET"),
  },
  paymentProvider: {
    mode: modeEnv("PAYMENT_PROVIDER_MODE"),
    apiBaseUrl: optionalEnv("PAYMENT_API_BASE_URL"),
    merchantId: optionalEnv("PAYMENT_MERCHANT_ID"),
    apiKey: optionalEnv("PAYMENT_API_KEY"),
    secret: optionalEnv("PAYMENT_SECRET"),
  },
  bankStatement: {
    mode: modeEnv("BANK_STATEMENT_MODE"),
    apiBaseUrl: optionalEnv("BANK_API_BASE_URL"),
    apiKey: optionalEnv("BANK_API_KEY"),
  },
  smsProvider: {
    mode: modeEnv("SMS_PROVIDER_MODE"),
    apiBaseUrl: optionalEnv("SMS_API_BASE_URL"),
    apiKey: optionalEnv("SMS_API_KEY"),
  },
  slipOcr: {
    mode: modeEnv("SLIP_OCR_MODE"),
    apiBaseUrl: optionalEnv("SLIP_OCR_API_BASE_URL"),
    apiKey: optionalEnv("SLIP_OCR_API_KEY"),
  },
};

env.gameProviderMode = env.gameProvider.mode;
env.paymentProviderMode = env.paymentProvider.mode;
env.smsProviderMode = env.smsProvider.mode;
env.slipOcrMode = env.slipOcr.mode;

if (!Number.isFinite(env.port) || env.port <= 0) {
  throw new Error("PORT must be a valid positive number");
}

function assertAbsolutePath(name, value, expectedPrefix) {
  const normalizedValue = value ? path.normalize(value) : "";
  const normalizedPrefix = path.normalize(expectedPrefix);
  const relative = normalizedValue ? path.relative(normalizedPrefix, normalizedValue) : "";
  if (
    !normalizedValue ||
    !path.isAbsolute(normalizedValue) ||
    relative === ".." ||
    relative.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relative)
  ) {
    throw new Error(`${name} must be an absolute path inside ${expectedPrefix}`);
  }
}

function assertProductionDatabaseUrl(databaseUrl, approvedHost = env.productionDatabaseHost) {
  if (
    !approvedHost ||
    approvedHost !== approvedHost.toLowerCase() ||
    !/^[a-z0-9-]+\.postgres\.database\.azure\.com$/.test(approvedHost)
  ) {
    throw new Error("PRODUCTION_DATABASE_HOST must name the exact approved Azure PostgreSQL server");
  }
  let parsed;
  try {
    parsed = new URL(databaseUrl);
  } catch (_error) {
    throw new Error("DATABASE_URL must be a valid PostgreSQL URL");
  }
  if (!["postgres:", "postgresql:"].includes(parsed.protocol)) {
    throw new Error("DATABASE_URL must use PostgreSQL");
  }
  if (parsed.pathname !== "/pg77_second_prod") {
    throw new Error("DATABASE_URL must target pg77_second_prod");
  }
  if (parsed.hostname !== approvedHost) {
    throw new Error("DATABASE_URL host must exactly match PRODUCTION_DATABASE_HOST");
  }
  const requiredParameters = {
    sslmode: "verify-full",
    connection_limit: null,
    connect_timeout: null,
    pool_timeout: null,
    application_name: env.telemetry.serviceName,
  };
  for (const [name, expected] of Object.entries(requiredParameters)) {
    const value = parsed.searchParams.get(name);
    if (!value || (expected && value !== expected)) {
      throw new Error(`DATABASE_URL must include approved ${name}`);
    }
  }
  const sslRootCert = parsed.searchParams.get("sslrootcert");
  if (!sslRootCert || !path.posix.isAbsolute(sslRootCert)) {
    throw new Error("DATABASE_URL must include an absolute sslrootcert path");
  }
}

function assertProductionConfig() {
  if (!env.isProduction) return;
  if (env.appEnv !== "production") {
    throw new Error("APP_ENV must be production when NODE_ENV is production");
  }
  if (optionalEnv("HOST") !== "127.0.0.1" || env.port !== 4100) {
    throw new Error("Production must bind to HOST=127.0.0.1 and PORT=4100");
  }
  if (env.publicApiBaseUrl !== "https://api-second.bn9.one") {
    throw new Error("PUBLIC_API_BASE_URL must be https://api-second.bn9.one");
  }
  if (!/^[a-z0-9][a-z0-9-]{2,62}$/.test(env.telemetry.serviceName)) {
    throw new Error("TELEMETRY_SERVICE_NAME must be an explicit normalized service identity");
  }
  if (env.trustProxyMode !== "loopback") {
    throw new Error("TRUST_PROXY_MODE must be loopback in production");
  }
  if (env.rateLimit.store !== "memory" || env.rateLimit.appInstanceCount !== 1) {
    throw new Error(
      "In-memory rate limiting requires RATE_LIMIT_STORE=memory and APP_INSTANCE_COUNT=1 in production",
    );
  }
  const configuredOrigins = parseProductionOrigins("CORS_ORIGIN", env.corsOrigins.join(","));
  const approvedOrigins = parseProductionOrigins("PRODUCTION_CORS_ORIGINS", env.approvedCorsOrigins);
  if (
    configuredOrigins.length !== approvedOrigins.length ||
    configuredOrigins.some((origin) => !approvedOrigins.includes(origin))
  ) {
    throw new Error("CORS_ORIGIN must exactly match PRODUCTION_CORS_ORIGINS");
  }
  if (env.corsCredentials) {
    throw new Error("CORS_CREDENTIALS must remain disabled for bearer-token production clients");
  }
  for (const [name, policy] of [["MEMBER", env.memberJwt], ["ADMIN", env.adminJwt]]) {
    if (!policy.secret || policy.secret === "development-only-change-me" || policy.secret.length < 32) {
      throw new Error(`${name}_JWT_SECRET must be a distinct secret of at least 32 characters`);
    }
  }
  if (env.memberJwt.secret === env.adminJwt.secret) {
    throw new Error("Member and admin JWT secrets must be distinct");
  }
  for (const [name, value] of [
    ["GAME_PROVIDER_MODE", env.gameProvider.mode],
    ["PAYMENT_PROVIDER_MODE", env.paymentProvider.mode],
    ["BANK_STATEMENT_MODE", env.bankStatement.mode],
    ["SMS_PROVIDER_MODE", env.smsProvider.mode],
    ["SLIP_OCR_MODE", env.slipOcr.mode],
  ]) {
    if (value !== "disabled") throw new Error(`${name} must be disabled in production`);
  }
  if ((optionalEnv("OROPLAY_MODE") || "disabled") !== "disabled") {
    throw new Error("OROPLAY_MODE must be disabled in production");
  }
  assertProductionDatabaseUrl(env.databaseUrl);
  assertAbsolutePath("RUNTIME_STATE_DIR", env.runtimePaths.state, "/home/pg77admin/apps/pg77-second/var");
  assertAbsolutePath("UPLOAD_DIR", env.runtimePaths.uploads, "/home/pg77admin/apps/pg77-second/var/uploads");
  assertAbsolutePath("RUNTIME_TEMP_DIR", env.runtimePaths.temp, "/home/pg77admin/apps/pg77-second/var/tmp");
  assertAbsolutePath("LOG_DIR", env.runtimePaths.logs, "/home/pg77admin/logs/pg77-second");
  assertAbsolutePath("BACKUP_DIR", env.runtimePaths.backups, "/home/pg77admin/backups/pg77-second");
}

env.assertProductionConfig = assertProductionConfig;
env.assertProductionDatabaseUrl = assertProductionDatabaseUrl;

module.exports = env;
