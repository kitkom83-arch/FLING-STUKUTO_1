const dotenv = require("dotenv");
const path = require("path");

// Load .env from the project root regardless of the process cwd (pm2 may start
// with a different working directory, which previously dropped DATABASE_URL).
dotenv.config({ path: path.resolve(__dirname, "../../.env") });

function optionalEnv(name) {
  const value = process.env[name];
  return typeof value === "string" && value.trim() ? value.trim() : "";
}

function modeEnv(name) {
  return optionalEnv(name) || "mock";
}

const defaultDevCorsOrigins = [
  "http://localhost:3000",
  "http://localhost:4000",
  "http://localhost:5173",
  "http://127.0.0.1:3000",
  "http://127.0.0.1:4000",
  "http://127.0.0.1:5173",
  "https://maha1.duckdns.org",
];

const env = {
  nodeEnv: process.env.NODE_ENV || "development",
  appEnv: optionalEnv("APP_ENV") || process.env.NODE_ENV || "development",
  port: Number(process.env.PORT || 4000),
  databaseUrl: process.env.DATABASE_URL,
  jwtSecret: process.env.JWT_SECRET || "development-only-change-me",
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "7d",
  publicApiBaseUrl: optionalEnv("PUBLIC_API_BASE_URL") || "https://maha1.duckdns.org",
  corsOrigins: (process.env.CORS_ORIGIN || defaultDevCorsOrigins.join(","))
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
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
  truemoney: {
    // mock (default) | live. Live requires the vendored TMNOne lib + axios and
    // a real per-tenant PIN configured via the admin panel.
    mode: modeEnv("TRUEMONEY_MODE"),
  },
  omise: {
    // mock (default) | live. Live hits api.omise.co with the per-tenant secret key.
    mode: modeEnv("OMISE_MODE"),
  },
  senior: {
    // The senior/network-owner control layer (ซีเนีย): multi-system overview,
    // central dashboard, billing, lock, central wallet. Enabled ONLY on the
    // senior instance. A child "betting-only" site sets SENIOR_ENABLED=false so
    // it can be handed to customers WITHOUT any senior surface (menu + API).
    // Default ON so the primary instance keeps working; children opt OUT.
    enabled: !/^(0|false|no|off|disabled)$/i.test(optionalEnv("SENIOR_ENABLED") || "1"),
  },
  webPush: {
    // VAPID keys for Web Push (แจ้งเตือนทะลุเว็บถึงมือถือ). publicKey is safe to
    // expose (embedded in client); privateKey MUST stay in env. Sending is a
    // no-op until privateKey is set. Public key has a built-in default so the
    // subscribe flow works even before the VPS env is configured.
    publicKey: optionalEnv("VAPID_PUBLIC_KEY") || "BMmYkStQ_lVl3UxqC-77eWRZN5D2gpVn6090tndI4d-ocEH5fz37i4sAPwV6eEbyxQh7R87WNddPG3NTdiQ37TI",
    privateKey: optionalEnv("VAPID_PRIVATE_KEY"),
    subject: optionalEnv("VAPID_SUBJECT") || "mailto:admin@maha1.duckdns.org",
  },
};

env.gameProviderMode = env.gameProvider.mode;
env.paymentProviderMode = env.paymentProvider.mode;
env.smsProviderMode = env.smsProvider.mode;
env.slipOcrMode = env.slipOcr.mode;

if (!Number.isFinite(env.port) || env.port <= 0) {
  throw new Error("PORT must be a valid positive number");
}

if (env.nodeEnv === "production" && env.jwtSecret === "development-only-change-me") {
  throw new Error("JWT_SECRET must be configured in production");
}

if (env.nodeEnv === "production" && env.corsOrigins.includes("*")) {
  throw new Error("CORS_ORIGIN must not be wildcard in production");
}

module.exports = env;
