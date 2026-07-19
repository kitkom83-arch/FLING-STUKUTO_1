function liveness(_req, res) {
  return res.json({
    ok: true,
    status: "alive",
  });
}

const SAFE_EXTERNAL_MODES = new Set(["mock", "sandbox", "disabled"]);

function safeMode(value) {
  const mode = String(value || "mock").trim().toLowerCase();
  return SAFE_EXTERNAL_MODES.has(mode) ? mode : "unsafe";
}

async function checkDatabaseConnected(env, prisma) {
  if (!env.databaseUrl) return false;

  try {
    await prisma.$queryRaw`SELECT 1`;
    return true;
  } catch (_error) {
    return false;
  }
}

async function compatibility(_req, res) {
  const env = require("../config/env");
  const prisma = require("../config/prisma");
  const { success } = require("../utils/response");

  return success(res, {
    ok: true,
    status: "ok",
    version: "0.1.0",
    timestamp: new Date(),
    environment: {
      nodeEnv: env.nodeEnv,
      appEnv: env.appEnv,
    },
    databaseConnected: await checkDatabaseConnected(env, prisma),
    externalModes: {
      gameProvider: safeMode(env.gameProvider.mode),
      paymentProvider: safeMode(env.paymentProvider.mode),
      bankStatement: safeMode(env.bankStatement.mode),
      smsProvider: safeMode(env.smsProvider.mode),
      slipOcr: safeMode(env.slipOcr.mode),
    },
  });
}

async function readiness(_req, res) {
  try {
    const env = require("../config/env");
    const prisma = require("../config/prisma");
    env.assertProductionConfig();
    if (!env.databaseUrl) throw new Error("Database configuration is missing");
    await prisma.$queryRaw`SELECT 1`;
    return res.json({ ok: true, status: "ready" });
  } catch (_error) {
    return res.status(503).json({ ok: false, status: "not_ready" });
  }
}

module.exports = {
  compatibility,
  health: compatibility,
  liveness,
  readiness,
};
