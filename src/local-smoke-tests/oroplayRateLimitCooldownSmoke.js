"use strict";

const assert = require("assert");
const Adapter = require("../adapters/game/OroplayProductionReadOnlyCatalogAdapter");

const environment = {
  OROPLAY_ENABLED: "1",
  OROPLAY_MODE: "transfer",
  OROPLAY_CATALOG_MODE: "production-read-only",
  OROPLAY_PRODUCTION_READ_ONLY: "1",
  OROPLAY_PRODUCTION_READ_ONLY_ACK: "I_ACKNOWLEDGE_PRODUCTION_CATALOG_READ_ONLY",
  OROPLAY_BASE_URL: "https://bs.sxvwlkohlv.com/api/v2",
  OROPLAY_CLIENT_ID: "MAHA289",
  OROPLAY_CLIENT_SECRET: "test-secret",
  NODE_ENV: "production",
  APP_ENV: "production-read-only-catalog",
};

(async () => {
  let calls = 0;
  let now = 1_000_000;
  const adapter = new Adapter({
    environment,
    now: () => now,
    fetchImpl: async () => {
      calls += 1;
      return { ok: false, status: 429, headers: { get: (name) => name === "retry-after" ? "120" : null } };
    },
  });

  await assert.rejects(adapter.token(), /token request failed with HTTP 429/);
  await assert.rejects(adapter.token(), /retry is delayed for 120 seconds/);
  assert.equal(calls, 1, "429 cooldown must suppress a second token request");

  console.log("OROPLAY_RATE_LIMIT_COOLDOWN_SMOKE_PASS");
})().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});