const assert = require("assert");
const {
  isAllowedTestBaseUrl,
  assertTestOnlyConfiguration,
} = require("../adapters/game/OroplayTestGameProviderAdapter");
const OroplayTestGameProviderAdapter = require("../adapters/game/OroplayTestGameProviderAdapter");

function validEnvironment(baseUrl) {
  return {
    NODE_ENV: "development-local",
    APP_ENV: "local-test",
    OROPLAY_ENABLED: "1",
    OROPLAY_MODE: "transfer",
    OROPLAY_BASE_URL: baseUrl,
  };
}

function expectBlocked(environment, label) {
  assert.throws(() => assertTestOnlyConfiguration(environment), /OroPlay Test/ , label);
}

assert.doesNotThrow(() => assertTestOnlyConfiguration(validEnvironment("https://bs.sxvwlkohlv.com/api/v2")));
assert.doesNotThrow(() => assertTestOnlyConfiguration(validEnvironment("https://bs.sxvwlkohlv.com/api/v2/")));
assert.strictEqual(isAllowedTestBaseUrl("https://bs.sxvwlkohlv.com/api/v2"), true);
assert.strictEqual(isAllowedTestBaseUrl("https://bs.sxvwlkohlv.com/api/v2/"), true);
expectBlocked(validEnvironment(""), "missing URL must fail closed");
expectBlocked(validEnvironment("https://other.example/api/v2"), "other host must fail closed");
expectBlocked(validEnvironment("https://bs.sxvwlkohlv.com/api/v1"), "other path must fail closed");
expectBlocked(validEnvironment("https://production.example/api/v2"), "production-like URL must fail closed");
expectBlocked({ ...validEnvironment("https://bs.sxvwlkohlv.com/api/v2"), NODE_ENV: "production" }, "production environment must fail closed");
expectBlocked({ ...validEnvironment("https://bs.sxvwlkohlv.com/api/v2"), APP_ENV: "staging" }, "non-local app environment must fail closed");

const originalEnvironment = {};
for (const [key, value] of Object.entries({
  ...validEnvironment("https://bs.sxvwlkohlv.com/api/v2"),
  OROPLAY_CLIENT_ID: "test-client",
  OROPLAY_CLIENT_SECRET: "test-secret",
})) {
  originalEnvironment[key] = process.env[key];
  process.env[key] = value;
}
try {
  const adapter = new OroplayTestGameProviderAdapter(undefined);
  assert.strictEqual(adapter.client.rawConfig.baseUrl, "https://bs.sxvwlkohlv.com/api/v2");
} finally {
  for (const [key, value] of Object.entries(originalEnvironment)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

console.log("OroPlay Test adapter config smoke: PASS");
