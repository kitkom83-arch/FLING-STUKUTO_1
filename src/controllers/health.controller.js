const fs = require("fs");
const path = require("path");
const env = require("../config/env");
const prisma = require("../config/prisma");
const { success } = require("../utils/response");

const SAFE_EXTERNAL_MODES = new Set(["mock", "sandbox", "disabled"]);

// Read the released version from the VERSION file (written by scripts/release.ps1)
// so /health reports exactly which pinned version production is running.
let APP_VERSION = "0.0.0";
try {
  APP_VERSION = fs.readFileSync(path.join(__dirname, "..", "..", "VERSION"), "utf8").trim() || "0.0.0";
} catch (_e) { /* VERSION file absent -> keep default */ }

function safeMode(value) {
  const mode = String(value || "mock").trim().toLowerCase();
  return SAFE_EXTERNAL_MODES.has(mode) ? mode : "unsafe";
}

async function checkDatabaseConnected() {
  if (!env.databaseUrl) return false;

  try {
    await prisma.$queryRaw`SELECT 1`;
    return true;
  } catch (_error) {
    return false;
  }
}

async function health(req, res) {
  return success(res, {
    ok: true,
    status: "ok",
    version: APP_VERSION,
    timestamp: new Date(),
    environment: {
      nodeEnv: env.nodeEnv,
      appEnv: env.appEnv,
    },
    databaseConnected: await checkDatabaseConnected(),
    externalModes: {
      gameProvider: safeMode(env.gameProvider.mode),
      paymentProvider: safeMode(env.paymentProvider.mode),
      bankStatement: safeMode(env.bankStatement.mode),
      smsProvider: safeMode(env.smsProvider.mode),
      slipOcr: safeMode(env.slipOcr.mode),
    },
    // Feature flags the UI can read BEFORE login (no auth). seniorEnabled gates
    // the whole ซีเนีย control layer so a child betting-only site hides it.
    features: {
      seniorEnabled: !!(env.senior && env.senior.enabled),
    },
  });
}

module.exports = {
  health,
};
