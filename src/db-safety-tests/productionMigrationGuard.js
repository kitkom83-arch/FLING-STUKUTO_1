"use strict";

const env = require("../config/env");

function fail(message) {
  console.error(`[production-migration-guard] ${message}`);
  process.exit(1);
}

if (env.nodeEnv !== "production" || env.appEnv !== "production") {
  fail("NODE_ENV and APP_ENV must both be production");
}
if (process.env.PRODUCTION_MIGRATION_APPROVED !== "pg77-second") {
  fail("PRODUCTION_MIGRATION_APPROVED must explicitly name pg77-second");
}

try {
  env.assertProductionConfig();
  env.assertProductionDatabaseUrl(env.databaseUrl);
} catch (error) {
  fail(error.message);
}

console.log("[production-migration-guard] approved target policy verified");
