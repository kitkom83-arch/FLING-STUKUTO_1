"use strict";

const { assertDbSafetyGuard } = require("./dbSafetyGuard");
const {
  ORO4_TRANSFER_PERSISTENCE_CASES,
  validatePlan,
} = require("./oroplayTransferPersistencePlan");
const {
  FIXTURE,
  runRehearsal,
} = require("./oroplayTransferPersistenceRehearsal");

function assertLocalDisposableTarget(env) {
  const parsed = new URL(env.DATABASE_URL);
  const localHosts = new Set(["localhost", "127.0.0.1", "[::1]"]);
  if (!localHosts.has(parsed.hostname.toLowerCase())) {
    throw new Error("ORO-4 rehearsal is restricted to a local disposable PostgreSQL target.");
  }
  if (env.ORO4_DISPOSABLE_DB_TARGET !== "confirmed") {
    throw new Error("ORO4_DISPOSABLE_DB_TARGET=confirmed is required.");
  }
}

async function run(env = process.env, createExecutor) {
  if (env.ORO4_DISPOSABLE_DB_REHEARSAL !== "approved") {
    throw new Error("ORO-4 disposable DB rehearsal requires explicit Gate-2 approval.");
  }
  assertDbSafetyGuard(env);
  assertLocalDisposableTarget(env);
  validatePlan();
  if (typeof createExecutor !== "function") {
    throw new TypeError("An injected Gate-2 executor factory is required.");
  }
  const executor = await createExecutor({
    databaseUrl: env.DATABASE_URL,
    fixture: FIXTURE,
  });
  return runRehearsal(executor, ORO4_TRANSFER_PERSISTENCE_CASES);
}

if (require.main === module) {
  run(process.env).catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}

module.exports = { assertLocalDisposableTarget, run };
