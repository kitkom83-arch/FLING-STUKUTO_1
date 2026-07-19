const assert = require("assert");
const fs = require("fs");
const Module = require("module");
const path = require("path");
const { spawnSync } = require("child_process");

const projectRoot = path.resolve(__dirname, "..", "..");

function runNode(source, env = {}) {
  const dependencyStub = [
    "const Module = require('module');",
    "const originalLoad = Module._load;",
    "Module._load = function(request, parent, isMain) {",
    "if (request === 'dotenv') return { config() {} };",
    "return originalLoad.call(this, request, parent, isMain);",
    "};",
  ].join("");
  return spawnSync(process.execPath, ["-e", `${dependencyStub}${source}`], {
    cwd: projectRoot,
    env: { ...process.env, ...env },
    encoding: "utf8",
  });
}

function productionEnv(overrides = {}) {
  return {
    NODE_ENV: "production",
    APP_ENV: "production",
    HOST: "127.0.0.1",
    PORT: "4100",
    PUBLIC_API_BASE_URL: "https://api-second.bn9.one",
    CORS_ORIGIN: "https://admin.bn9.one",
    PRODUCTION_CORS_ORIGINS: "https://admin.bn9.one",
    CORS_CREDENTIALS: "false",
    TELEMETRY_SERVICE_NAME: "pg77-second-api",
    TRUST_PROXY_MODE: "loopback",
    RATE_LIMIT_STORE: "memory",
    APP_INSTANCE_COUNT: "1",
    AUTH_MAX_FAILED_ATTEMPTS: "5",
    AUTH_LOCKOUT_MINUTES: "15",
    MEMBER_JWT_SECRET: "member-secret-that-is-at-least-32-characters",
    ADMIN_JWT_SECRET: "admin-secret-that-is-at-least-32-characters",
    GAME_PROVIDER_MODE: "disabled",
    PAYMENT_PROVIDER_MODE: "disabled",
    BANK_STATEMENT_MODE: "disabled",
    SMS_PROVIDER_MODE: "disabled",
    SLIP_OCR_MODE: "disabled",
    OROPLAY_MODE: "disabled",
    PRODUCTION_DATABASE_HOST: "pg77-second.postgres.database.azure.com",
    DATABASE_URL:
      "postgresql://app:placeholder@pg77-second.postgres.database.azure.com:5432/pg77_second_prod?sslmode=verify-full&sslrootcert=%2Fetc%2Fssl%2Fcerts%2Fazure-postgresql-ca.pem&connection_limit=8&connect_timeout=10&pool_timeout=10&application_name=pg77-second-api",
    RUNTIME_STATE_DIR: "/home/pg77admin/apps/pg77-second/var",
    UPLOAD_DIR: "/home/pg77admin/apps/pg77-second/var/uploads",
    RUNTIME_TEMP_DIR: "/home/pg77admin/apps/pg77-second/var/tmp",
    LOG_DIR: "/home/pg77admin/logs/pg77-second",
    BACKUP_DIR: "/home/pg77admin/backups/pg77-second",
    ...overrides,
  };
}

function expectProductionValidationFailure(overrides, expectedMessage) {
  const result = runNode(
    "require('./src/config/env').assertProductionConfig()",
    productionEnv(overrides),
  );
  assert.notStrictEqual(result.status, 0, "invalid production configuration was accepted");
  assert.match(`${result.stderr}${result.stdout}`, expectedMessage);
}

function testProductionConfiguration() {
  const valid = runNode(
    [
      "const env = require('./src/config/env');",
      "env.assertProductionConfig();",
      "if (env.memberJwt.secret === env.adminJwt.secret) process.exit(2);",
      "if (env.port !== 4100) process.exit(3);",
    ].join(""),
    productionEnv(),
  );
  assert.strictEqual(valid.status, 0, valid.stderr);

  expectProductionValidationFailure({ HOST: "0.0.0.0" }, /HOST=127\.0\.0\.1/);
  expectProductionValidationFailure({ APP_ENV: "" }, /APP_ENV must be production/);
  expectProductionValidationFailure({ APP_ENV: "staging" }, /APP_ENV must be production/);
  expectProductionValidationFailure(
    { ADMIN_JWT_SECRET: "member-secret-that-is-at-least-32-characters" },
    /must be distinct/,
  );
  expectProductionValidationFailure(
    { DATABASE_URL: "postgresql://app:x@localhost:5432/pg77_second_prod" },
    /exactly match PRODUCTION_DATABASE_HOST/,
  );
  expectProductionValidationFailure(
    { PRODUCTION_DATABASE_HOST: "" },
    /must name the exact approved Azure PostgreSQL server/,
  );
  expectProductionValidationFailure(
    { PRODUCTION_DATABASE_HOST: "other.postgres.database.azure.com" },
    /exactly match PRODUCTION_DATABASE_HOST/,
  );
  expectProductionValidationFailure(
    { PRODUCTION_DATABASE_HOST: "*.postgres.database.azure.com" },
    /must name the exact approved Azure PostgreSQL server/,
  );
  expectProductionValidationFailure(
    { CORS_ORIGIN: "https://unapproved.bn9.one" },
    /exactly match PRODUCTION_CORS_ORIGINS/,
  );
  expectProductionValidationFailure(
    { PRODUCTION_CORS_ORIGINS: "" },
    /non-empty, duplicate-free origin list/,
  );
  expectProductionValidationFailure(
    { CORS_ORIGIN: "https://admin.bn9.one/" },
    /normalized HTTPS origins without paths/,
  );
  expectProductionValidationFailure(
    { CORS_ORIGIN: "https://admin.bn9.one,https://admin.bn9.one" },
    /duplicate-free origin list/,
  );
  expectProductionValidationFailure(
    {
      CORS_ORIGIN: "https://staging-api.bn9.one",
      PRODUCTION_CORS_ORIGINS: "https://staging-api.bn9.one",
    },
    /normalized HTTPS origins without paths/,
  );
  expectProductionValidationFailure({ OROPLAY_MODE: "live" }, /OROPLAY_MODE must be disabled/);
  expectProductionValidationFailure(
    { TELEMETRY_SERVICE_NAME: "" },
    /TELEMETRY_SERVICE_NAME must be an explicit normalized service identity/,
  );
  expectProductionValidationFailure(
    { TRUST_PROXY_MODE: "disabled" },
    /TRUST_PROXY_MODE must be loopback/,
  );
  expectProductionValidationFailure(
    { RATE_LIMIT_STORE: "memory", APP_INSTANCE_COUNT: "2" },
    /APP_INSTANCE_COUNT=1/,
  );
  expectProductionValidationFailure(
    { RATE_LIMIT_STORE: "redis", APP_INSTANCE_COUNT: "1" },
    /RATE_LIMIT_STORE=memory/,
  );
  expectProductionValidationFailure(
    { AUTH_MAX_FAILED_ATTEMPTS: "" },
    /AUTH_MAX_FAILED_ATTEMPTS must be an explicit positive integer in production/,
  );
  expectProductionValidationFailure(
    { AUTH_MAX_FAILED_ATTEMPTS: "0" },
    /AUTH_MAX_FAILED_ATTEMPTS must be an explicit positive integer in production/,
  );
  expectProductionValidationFailure(
    { AUTH_MAX_FAILED_ATTEMPTS: "5.5" },
    /AUTH_MAX_FAILED_ATTEMPTS must be an explicit positive integer in production/,
  );
  expectProductionValidationFailure(
    { AUTH_LOCKOUT_MINUTES: "" },
    /AUTH_LOCKOUT_MINUTES must be an explicit positive integer in production/,
  );
  expectProductionValidationFailure(
    { AUTH_LOCKOUT_MINUTES: "-1" },
    /AUTH_LOCKOUT_MINUTES must be an explicit positive integer in production/,
  );
  expectProductionValidationFailure(
    { AUTH_LOCKOUT_MINUTES: "fifteen" },
    /AUTH_LOCKOUT_MINUTES must be an explicit positive integer in production/,
  );
  expectProductionValidationFailure(
    { RUNTIME_STATE_DIR: "/home/pg77admin/apps/pg77-second/var-evil" },
    /must be an absolute path inside/,
  );
  expectProductionValidationFailure(
    { LOG_DIR: "/home/pg77admin/logs/pg77-second-archive" },
    /must be an absolute path inside/,
  );
}

function mockResponse() {
  return {
    headers: {},
    statusCode: 200,
    setHeader(name, value) {
      this.headers[name] = value;
      return this;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
    set(name, value) {
      return this.setHeader(name, value);
    },
    on(event, handler) {
      this.events = this.events || {};
      this.events[event] = handler;
      return this;
    },
  };
}

async function testHealthSemantics() {
  const envPath = require.resolve("../config/env");
  const prismaPath = require.resolve("../config/prisma");
  const controllerPath = require.resolve("../controllers/health.controller");
  delete require.cache[controllerPath];
  delete require.cache[envPath];
  delete require.cache[prismaPath];

  const originalLoad = Module._load;
  let dependencyLoaded = false;
  Module._load = function dependencyGuard(request, parent, isMain) {
    if (
      parent?.filename === controllerPath &&
      (request === "../config/env" || request === "../config/prisma")
    ) {
      dependencyLoaded = true;
      throw new Error(`liveness eagerly loaded ${request}`);
    }
    return originalLoad.call(this, request, parent, isMain);
  };

  let health;
  try {
    health = require(controllerPath);
    const liveResponse = mockResponse();
    health.liveness({}, liveResponse);
    assert.strictEqual(liveResponse.statusCode, 200);
    assert.deepStrictEqual(liveResponse.body, { ok: true, status: "alive" });
    assert.strictEqual(dependencyLoaded, false);
  } finally {
    Module._load = originalLoad;
    delete require.cache[controllerPath];
  }

  require.cache[envPath] = {
    exports: {
      appEnv: "local-test",
      bankStatement: { mode: "mock" },
      databaseUrl: "configured",
      gameProvider: { mode: "mock" },
      nodeEnv: "test",
      paymentProvider: { mode: "sandbox" },
      slipOcr: { mode: "disabled" },
      smsProvider: { mode: "mock" },
    },
  };
  require.cache[prismaPath] = {
    exports: { $queryRaw: async () => [{ "?column?": 1 }] },
  };
  delete require.cache[controllerPath];
  health = require(controllerPath);
  const compatibilityResponse = mockResponse();
  await health.compatibility({}, compatibilityResponse);
  assert.strictEqual(compatibilityResponse.statusCode, 200);
  assert.strictEqual(compatibilityResponse.body.success, true);
  assert.strictEqual(compatibilityResponse.body.data.ok, true);
  assert.strictEqual(compatibilityResponse.body.data.status, "ok");
  assert.strictEqual(compatibilityResponse.body.data.databaseConnected, true);
  assert.deepStrictEqual(compatibilityResponse.body.data.externalModes, {
    gameProvider: "mock",
    paymentProvider: "sandbox",
    bankStatement: "mock",
    smsProvider: "mock",
    slipOcr: "disabled",
  });

  require.cache[envPath] = {
    exports: {
      assertProductionConfig() {},
      databaseUrl: "configured",
    },
  };
  require.cache[prismaPath] = {
    exports: { $queryRaw: async () => { throw new Error("unavailable"); } },
  };
  delete require.cache[controllerPath];
  health = require(controllerPath);

  const readyResponse = mockResponse();
  await health.readiness({}, readyResponse);
  assert.strictEqual(readyResponse.statusCode, 503);
  assert.deepStrictEqual(readyResponse.body, { ok: false, status: "not_ready" });
  assert.doesNotMatch(JSON.stringify(readyResponse.body), /unavailable|configured/i);

  require.cache[envPath] = {
    exports: {
      assertProductionConfig() {
        throw new Error("invalid secret production identifier");
      },
      databaseUrl: "configured",
    },
  };
  require.cache[prismaPath] = {
    exports: {
      $queryRaw: async () => {
        throw new Error("database probe must not run after invalid configuration");
      },
    },
  };
  delete require.cache[controllerPath];
  health = require(controllerPath);
  const invalidConfigResponse = mockResponse();
  await health.readiness({}, invalidConfigResponse);
  assert.strictEqual(invalidConfigResponse.statusCode, 503);
  assert.deepStrictEqual(invalidConfigResponse.body, { ok: false, status: "not_ready" });
}

function testRequestTelemetry() {
  const telemetryPath = require.resolve("../utils/telemetry");
  const middlewarePath = require.resolve("../middleware/requestTelemetry");
  const originalTelemetry = require.cache[telemetryPath];
  const events = [];
  require.cache[telemetryPath] = {
    exports: {
      writeTelemetry(level, context) {
        events.push({ level, context });
      },
    },
  };
  delete require.cache[middlewarePath];

  try {
    const { requestTelemetry } = require(middlewarePath);
    const accepted = mockResponse();
    const acceptedRequest = {
      get(name) {
        return name === "x-request-id" ? "request_123-valid" : undefined;
      },
      method: "GET",
      originalUrl: "/health",
    };
    requestTelemetry(acceptedRequest, accepted, () => {});
    assert.strictEqual(acceptedRequest.requestId, "request_123-valid");
    assert.strictEqual(acceptedRequest.correlationId, "request_123-valid");
    assert.strictEqual(accepted.headers["x-request-id"], "request_123-valid");
    assert.strictEqual(accepted.headers["x-correlation-id"], "request_123-valid");
    accepted.events.finish();
    assert.strictEqual(events[0].context.requestId, "request_123-valid");

    const fallback = mockResponse();
    const fallbackRequest = {
      get(name) {
        if (name === "x-request-id") return "invalid id with spaces";
        if (name === "x-correlation-id") return "correlation-456";
        return undefined;
      },
      method: "GET",
      originalUrl: "/ready",
    };
    requestTelemetry(fallbackRequest, fallback, () => {});
    assert.strictEqual(fallbackRequest.requestId, "correlation-456");

    const generated = mockResponse();
    const generatedRequest = {
      get() {
        return "invalid id with spaces";
      },
      method: "GET",
      originalUrl: "/health",
    };
    requestTelemetry(generatedRequest, generated, () => {});
    assert.match(generatedRequest.requestId, /^[0-9a-f-]{36}$/);
    assert.strictEqual(generatedRequest.correlationId, generatedRequest.requestId);
  } finally {
    delete require.cache[middlewarePath];
    if (originalTelemetry) require.cache[telemetryPath] = originalTelemetry;
    else delete require.cache[telemetryPath];
  }
}

function testTelemetryRedaction() {
  const envPath = require.resolve("../config/env");
  const telemetryPath = require.resolve("../utils/telemetry");
  const originalEnv = require.cache[envPath];
  const originalTelemetry = require.cache[telemetryPath];
  require.cache[envPath] = {
    exports: { telemetry: { serviceName: "configured-foundation-service" } },
  };
  delete require.cache[telemetryPath];

  try {
    const { redactLogValue, writeTelemetry } = require(telemetryPath);
    const rawSecret = "highly-sensitive-value";
    const rawEmail = "person@example.test";
    const redacted = redactLogValue({
      authorization: `Bearer ${rawSecret}`,
      cookie: `session=${rawSecret}`,
      password: rawSecret,
      profile: {
        auth: rawSecret,
        email: rawEmail,
        phone: "+66 81 234 5678",
        note: `token=${rawSecret}; contact ${rawEmail}`,
      },
      nested: [{ apiKey: rawSecret }],
    });
    const serialized = JSON.stringify(redacted);
    assert.strictEqual(redacted.profile.auth, "[redacted]");
    assert.doesNotMatch(serialized, new RegExp(rawSecret));
    assert.doesNotMatch(serialized, /person@example\.test|\+66 81 234 5678/);
    assert.match(serialized, /\[redacted\]/);

    const circular = {};
    circular.self = circular;
    assert.strictEqual(redactLogValue(circular).self, "[circular]");

    const output = [];
    const originalLog = console.log;
    console.log = (line) => output.push(line);
    try {
      writeTelemetry("info", { event: "redaction_test", password: rawSecret });
    } finally {
      console.log = originalLog;
    }
    assert.strictEqual(output.length, 1);
    assert.match(output[0], /"service":"configured-foundation-service"/);
    assert.doesNotMatch(output[0], new RegExp(rawSecret));
  } finally {
    delete require.cache[telemetryPath];
    if (originalTelemetry) require.cache[telemetryPath] = originalTelemetry;
    if (originalEnv) require.cache[envPath] = originalEnv;
    else delete require.cache[envPath];
  }
}

function testStableErrorEnvelope() {
  const { fail } = require("../utils/response");
  const response = mockResponse();
  fail(response, "Internal server error", 500);
  assert.strictEqual(response.statusCode, 500);
  assert.deepStrictEqual(response.body, {
    success: false,
    message: "Internal server error",
    errors: {},
  });
}

function testHealthRoutePolicy() {
  const appSource = fs.readFileSync(path.join(projectRoot, "src", "app.js"), "utf8");
  const routesSource = fs.readFileSync(path.join(projectRoot, "src", "routes", "index.js"), "utf8");
  assert.match(
    appSource,
    /app\.get\(\s*\["\/ready", "\/api\/ready"\],\s*requireLoopbackReadiness,\s*readinessRateLimit,/s,
  );
  assert.match(appSource, /app\.get\("\/health", healthController\.liveness\)/);
  assert.match(
    appSource,
    /app\.get\("\/api\/health", asyncHandler\(healthController\.compatibility\)\)/,
  );
  assert.doesNotMatch(routesSource, /router\.get\(["']\/(?:health|ready)["']/);
}

function testProductionSurfaceGuard() {
  const envPath = require.resolve("../config/env");
  const guardPath = require.resolve("../middleware/productionSurfaceGuard");
  require.cache[envPath] = { exports: { isProduction: true } };
  delete require.cache[guardPath];
  const productionSurfaceGuard = require(guardPath);

  for (const [method, route] of [
    ["POST", "/api/deposits"],
    ["POST", "/API/DEPOSITS/"],
    ["POST", "/api/withdrawals///"],
    ["POST", "/admin/members/member-1/credit/add"],
    ["POST", "/api/admin/members/member-1/credit/remove/"],
    ["POST", "/API/ADMIN/DEPOSITS/deposit-1/APPROVE"],
    ["POST", "/admin/deposits/deposit-1/reject/"],
    ["POST", "/api/admin/withdrawals/withdrawal-1/approve"],
    ["POST", "/admin/withdrawals/withdrawal-1/reject"],
    ["POST", "/API/ADMIN/WITHDRAWALS/withdrawal-1/MARK-PAID/"],
  ]) {
    const denied = mockResponse();
    productionSurfaceGuard(
      { method, path: route },
      denied,
      () => { throw new Error(`denied route reached next middleware: ${route}`); },
    );
    assert.strictEqual(denied.statusCode, 404, route);
  }

  for (const [method, route] of [
    ["POST", "/api/auth/login"],
    ["GET", "/api/deposits/"],
    ["OPTIONS", "/api/withdrawals"],
    ["POST", "/api/admin/members/member-1/points/add"],
    ["POST", "/api/admin/members/member-1/block"],
    ["POST", "/api/admin/bank-accounts/account-1/approve"],
    ["POST", "/api/oroplayable"],
  ]) {
    let allowed = false;
    productionSurfaceGuard(
      { method, path: route },
      mockResponse(),
      () => { allowed = true; },
    );
    assert.strictEqual(allowed, true, route);
  }
}

function testReadinessProtection() {
  const {
    isLoopbackAddress,
    readinessRateLimit,
    requireLoopbackReadiness,
  } = require("../middleware/readinessAccess");
  assert.strictEqual(isLoopbackAddress("127.0.0.1"), true);
  assert.strictEqual(isLoopbackAddress("::1"), true);
  assert.strictEqual(isLoopbackAddress("::ffff:127.0.0.1"), true);
  assert.strictEqual(isLoopbackAddress("203.0.113.10"), false);

  let allowed = false;
  requireLoopbackReadiness(
    { ip: "127.0.0.1" },
    mockResponse(),
    () => { allowed = true; },
  );
  assert.strictEqual(allowed, true);

  let socketAllowed = false;
  requireLoopbackReadiness(
    { socket: { remoteAddress: "::ffff:127.0.0.1" } },
    mockResponse(),
    () => { socketAllowed = true; },
  );
  assert.strictEqual(socketAllowed, true);

  const denied = mockResponse();
  requireLoopbackReadiness(
    { ip: "203.0.113.10", socket: { remoteAddress: "127.0.0.1" } },
    denied,
    () => { throw new Error("external readiness request was allowed"); },
  );
  assert.strictEqual(denied.statusCode, 404);

  const forwardedSpoofDenied = mockResponse();
  requireLoopbackReadiness(
    {
      ip: "203.0.113.10",
      socket: { remoteAddress: "127.0.0.1" },
      headers: { "x-forwarded-for": "127.0.0.1" },
    },
    forwardedSpoofDenied,
    () => { throw new Error("spoofed forwarded address was allowed"); },
  );
  assert.strictEqual(forwardedSpoofDenied.statusCode, 404);

  let limiterPasses = 0;
  for (let attempt = 0; attempt < 30; attempt += 1) {
    readinessRateLimit(
      { ip: "127.0.0.1" },
      mockResponse(),
      () => { limiterPasses += 1; },
    );
  }
  const throttled = mockResponse();
  readinessRateLimit(
    { ip: "127.0.0.1" },
    throttled,
    () => { limiterPasses += 1; },
  );
  assert.strictEqual(limiterPasses, 30);
  assert.strictEqual(throttled.statusCode, 429);
}

function testRateLimit() {
  const { RATE_LIMIT_STORE_KIND, createRateLimit } = require("../middleware/rateLimit");
  assert.strictEqual(RATE_LIMIT_STORE_KIND, "memory-single-process");
  const limiter = createRateLimit({ keyPrefix: "test", windowMs: 60_000, max: 1 });
  const request = { ip: "127.0.0.1" };
  let nextCalls = 0;
  limiter(request, mockResponse(), () => { nextCalls += 1; });
  const denied = mockResponse();
  limiter(request, denied, () => { nextCalls += 1; });
  assert.strictEqual(nextCalls, 1);
  assert.strictEqual(denied.statusCode, 429);
  assert.deepStrictEqual(denied.body, {
    success: false,
    message: "Too many requests",
    errors: {},
  });

  const socketLimiter = createRateLimit({ keyPrefix: "socket", windowMs: 60_000, max: 1 });
  let socketNextCalls = 0;
  socketLimiter(
    { socket: { remoteAddress: "127.0.0.2" } },
    mockResponse(),
    () => { socketNextCalls += 1; },
  );
  const socketDenied = mockResponse();
  socketLimiter(
    { socket: { remoteAddress: "127.0.0.2" } },
    socketDenied,
    () => { socketNextCalls += 1; },
  );
  assert.strictEqual(socketNextCalls, 1);
  assert.strictEqual(socketDenied.statusCode, 429);

  const boundedLimiter = createRateLimit({
    keyPrefix: "bounded",
    windowMs: 60_000,
    max: 1,
    maxEntries: 2,
  });
  for (const ip of ["192.0.2.1", "192.0.2.2", "192.0.2.3", "192.0.2.4"]) {
    boundedLimiter({ ip }, mockResponse(), () => {});
    assert.ok(boundedLimiter.getStoreSize() <= 2);
  }
  assert.strictEqual(boundedLimiter.getStoreSize(), 2);
}

function testProductionMigrationGuard() {
  const rejected = runNode(
    "require('./src/db-safety-tests/productionMigrationGuard')",
    productionEnv({ APP_ENV: "production", PRODUCTION_MIGRATION_APPROVED: "" }),
  );
  assert.notStrictEqual(rejected.status, 0, "migration guard accepted a missing approval");
  assert.match(
    `${rejected.stderr}${rejected.stdout}`,
    /PRODUCTION_MIGRATION_APPROVED must explicitly name pg77-second/,
  );
}

async function main() {
  testProductionConfiguration();
  await testHealthSemantics();
  testRequestTelemetry();
  testTelemetryRedaction();
  testStableErrorEnvelope();
  testHealthRoutePolicy();
  testProductionSurfaceGuard();
  testReadinessProtection();
  testRateLimit();
  testProductionMigrationGuard();
  console.log("Production readiness safety checks passed.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
