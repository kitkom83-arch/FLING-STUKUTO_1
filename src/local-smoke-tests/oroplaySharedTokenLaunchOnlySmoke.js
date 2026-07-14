"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { OroplaySharedTokenManager } = require("../adapters/game/OroplaySharedTokenManager");
(async () => {
  let calls = 0;
  const manager = new OroplaySharedTokenManager({
    environment: { OROPLAY_BASE_URL: "https://example.invalid/api/v2", OROPLAY_CLIENT_ID: "test-client", OROPLAY_CLIENT_SECRET: "test-secret" },
    fetchImpl: async () => { calls += 1; return { ok: true, status: 200, json: async () => ({ token: "token-1", expiration: 4_102_444_800 }) }; },
  });
  assert.deepEqual(await Promise.all([manager.token(), manager.token()]), ["token-1", "token-1"]);
  assert.equal(calls, 1, "concurrent callers must share one token request");
  const root = path.resolve(__dirname, "..");
  const catalog = fs.readFileSync(path.join(root, "adapters", "game", "OroplayProductionReadOnlyCatalogAdapter.js"), "utf8");
  const launch = fs.readFileSync(path.join(root, "adapters", "game", "OroplayControlledLaunchCheckAdapter.js"), "utf8");
  assert(catalog.includes("getSharedOroplayTokenManager"), "catalog must use shared token manager");
  assert(launch.includes("getSharedOroplayTokenManager().token()"), "launch must use shared token manager");
  assert(!launch.includes("const game = await verifySelectedGame()"), "launch must not re-fetch catalog");
  console.log("OROPLAY_SHARED_TOKEN_LAUNCH_ONLY_SMOKE_PASS");
})().catch((error) => { console.error(error.stack || error.message); process.exitCode = 1; });