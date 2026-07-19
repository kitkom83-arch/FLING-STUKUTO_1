const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const sourcePath = path.join(__dirname, "..", "admin-portal-ui", "app.js");
const source = fs.readFileSync(sourcePath, "utf8");

function extractFunction(name) {
  const asyncMarker = `async function ${name}(`;
  const regularMarker = `function ${name}(`;
  const marker = source.includes(asyncMarker) ? asyncMarker : regularMarker;
  const start = source.indexOf(marker);
  assert.notStrictEqual(start, -1, `${name} must exist`);
  const bodyStart = source.indexOf("){", start) + 1;
  assert.notStrictEqual(bodyStart, 0, `${name} body must exist`);
  let depth = 0;
  let quote = "";
  let escaped = false;

  for (let index = bodyStart; index < source.length; index += 1) {
    const character = source[index];
    if (quote) {
      if (escaped) escaped = false;
      else if (character === "\\") escaped = true;
      else if (character === quote) quote = "";
      continue;
    }
    if (character === "'" || character === '"' || character === "`") {
      quote = character;
      continue;
    }
    if (character === "{") depth += 1;
    if (character === "}") {
      depth -= 1;
      if (depth === 0) return source.slice(start, index + 1);
    }
  }
  throw new Error(`Could not extract ${name}`);
}

function createLoginBootstrapHarness() {
  const storage = new Map();
  const responses = [
    response(200, {
      success: true,
      data: { mfaConfigured: true, mfaChallengeToken: "challenge-token" },
    }),
    response(200, {
      success: true,
      data: { token: "verified-token", admin: { id: "admin-1" } },
    }),
    response(200, {
      success: true,
      data: { id: "admin-1", siteId: "site-1", role: "ADMIN" },
    }),
  ];
  const requestedPaths = [];
  const appState = {
    coreAdmin: {},
    realAdmin: { admin: null },
  };
  const sandbox = {
    API_BASE_URL: "/api",
    ADMIN_TOKEN_STORAGE_KEY: "pg77_admin_token",
    adminAuthGeneration: 1,
    appState,
    fetch: async (url) => {
      requestedPaths.push(url);
      return responses.shift();
    },
    sessionStorage: {
      getItem: (key) => storage.get(key) || null,
      setItem: (key, value) => storage.set(key, value),
      removeItem: (key) => storage.delete(key),
    },
    getAdminHeaders: (_extra, token) => (token ? { Authorization: `Bearer ${token}` } : {}),
    safeText: (value, fallback) => (value == null ? fallback : String(value)),
    filterSensitiveFields: (value) => {
      if (!value || typeof value !== "object") return value;
      if (Array.isArray(value)) return value.map(sandbox.filterSensitiveFields);
      return Object.fromEntries(
        Object.entries(value)
          .filter(([key]) => !/token|password|secret/i.test(key))
          .map(([key, item]) => [key, sandbox.filterSensitiveFields(item)])
      );
    },
    lastApiMessage: "",
    Error,
    JSON,
    Object,
  };
  const functions = [
    "getAdminRequestContext",
    "isAdminGenerationCurrent",
    "isAdminRequestCurrent",
    "apiRequest",
    "apiGet",
    "apiPost",
    "getAdminAuthToken",
    "saveAdminAuth",
    "fetchAdminMe",
    "commitAdminMe",
  ].map(extractFunction).join("\n");
  vm.runInNewContext(`${functions}; this.helpers = {
    getAdminRequestContext,
    isAdminGenerationCurrent,
    isAdminRequestCurrent,
    apiPost,
    getAdminAuthToken,
    saveAdminAuth,
    fetchAdminMe,
    commitAdminMe
  };`, sandbox);

  return {
    appState,
    helpers: sandbox.helpers,
    requestedPaths,
    storage,
  };
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

function createApiRequestHarness() {
  const storage = new Map([["pg77_admin_token", "old-token"]]);
  const pending = deferred();
  const effects = { clears: 0, toasts: [], lastApiMessage: "" };
  let generation = 1;
  const context = { generation: 1, token: "old-token" };
  const sandbox = {
    API_BASE_URL: "/api",
    fetch: () => pending.promise,
    getAdminRequestContext: () => context,
    getAdminHeaders: () => ({}),
    safeText: (value, fallback) => (value == null ? fallback : String(value)),
    filterSensitiveFields: (value) => value,
    isAdminRequestCurrent: (requestContext) =>
      requestContext.generation === generation &&
      requestContext.token === storage.get("pg77_admin_token"),
    clearAdminSession: () => {
      effects.clears += 1;
      generation += 1;
      storage.delete("pg77_admin_token");
    },
    showToast: (...args) => effects.toasts.push(args),
    lastApiMessage: "",
    Error,
    JSON,
    Object,
  };
  vm.runInNewContext(`${extractFunction("apiRequest")}; this.apiRequest = apiRequest;`, sandbox);
  return {
    context,
    effects,
    pending,
    request: sandbox.apiRequest,
    replaceSession(token) {
      generation += 1;
      storage.set("pg77_admin_token", token);
    },
    getLastApiMessage() {
      return sandbox.lastApiMessage;
    },
  };
}

function response(status, payload) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(payload),
  };
}

async function testStale401CannotClearNewSession() {
  const harness = createApiRequestHarness();
  const request = harness.request("/admin/me", { context: harness.context });
  harness.replaceSession("new-token");
  harness.pending.resolve(response(401, { success: false, message: "Token expired" }));
  await assert.rejects(request, (error) => error.code === "ADMIN_REQUEST_STALE");
  assert.strictEqual(harness.effects.clears, 0);
  assert.deepStrictEqual(harness.effects.toasts, []);
}

async function testStaleSuccessCannotPublishResponseState() {
  const harness = createApiRequestHarness();
  const request = harness.request("/admin/reports/summary", { context: harness.context });
  harness.replaceSession("new-token");
  harness.pending.resolve(response(200, { success: true, message: "old response", data: { count: 99 } }));
  await assert.rejects(request, (error) => error.code === "ADMIN_REQUEST_STALE");
  assert.strictEqual(harness.getLastApiMessage(), "");
}

async function testCurrent401FailsClosed() {
  const harness = createApiRequestHarness();
  const request = harness.request("/admin/me", { context: harness.context });
  harness.pending.resolve(response(401, { success: false, message: "Token expired" }));
  await assert.rejects(request, (error) => error.status === 401);
  assert.strictEqual(harness.effects.clears, 1);
  assert.strictEqual(harness.effects.toasts.length, 1);
}

async function testMfaTokenBootstrapsBeforePersistence() {
  const harness = createLoginBootstrapHarness();
  const {
    apiPost,
    getAdminAuthToken,
    getAdminRequestContext,
    fetchAdminMe,
    isAdminRequestCurrent,
    saveAdminAuth,
    commitAdminMe,
  } = harness.helpers;

  const passwordAuth = await apiPost(
    "/admin/auth/login",
    { username: "admin", password: "password" },
    { publicRequest: true, suppressAuthReset: true }
  );
  const auth = await apiPost(
    "/admin/auth/mfa/verify",
    { challengeToken: passwordAuth.mfaChallengeToken, code: "123456" },
    { publicRequest: true, suppressAuthReset: true }
  );
  const token = getAdminAuthToken(auth);
  assert.strictEqual(token, "verified-token", "MFA verification token must remain available in memory");
  assert.strictEqual(harness.storage.has("pg77_admin_token"), false, "Token must not be persisted before /admin/me");

  const context = getAdminRequestContext(1, token, true);
  const admin = await fetchAdminMe(context, { suppressAuthReset: true });
  assert.strictEqual(isAdminRequestCurrent(context), true);
  assert.strictEqual(harness.storage.has("pg77_admin_token"), false, "Bootstrap must not persist credentials");

  saveAdminAuth(auth);
  assert.strictEqual(commitAdminMe(admin, context), true);
  assert.strictEqual(harness.storage.get("pg77_admin_token"), "verified-token");
  assert.strictEqual(harness.appState.realAdmin.admin.id, "admin-1");
  assert.deepStrictEqual(
    harness.requestedPaths,
    ["/api/admin/auth/login", "/api/admin/auth/mfa/verify", "/api/admin/me"]
  );
}

function assertSourceContracts() {
  assert.match(
    source,
    /const generation=beginAdminAuthAttempt\(\);[\s\S]*clearAdminSession\(\{invalidate:false\}\);[\s\S]*apiPost\('\/admin\/auth\/login'[\s\S]*mfaConfigured[\s\S]*mfaChallengeToken[\s\S]*apiPost\('\/admin\/auth\/mfa\/verify'[\s\S]*getAdminRequestContext\(generation,token,true\)[\s\S]*fetchAdminMe\(context,\{suppressAuthReset:true\}\)[\s\S]*saveAdminAuth\(auth\)[\s\S]*commitAdminMe\(admin,context\)/
  );
  assert.match(source, /name="mfaCode"[\s\S]*autocomplete="one-time-code"[\s\S]*required/);
  const loginFormMarker = source.indexOf("const form=event.target.closest('[data-real-login-form]')");
  const loginHandlerStart = source.lastIndexOf(
    "document.addEventListener('submit',async(event)=>",
    loginFormMarker
  );
  const loginHandler = source.slice(loginHandlerStart, source.indexOf("},true);", loginFormMarker) + 8);
  assert.match(loginHandler, /if\(!passwordAuth\|\|!passwordAuth\.mfaConfigured\|\|!passwordAuth\.mfaChallengeToken\)throw new Error/);
  assert.match(loginHandler, /catch\(error\)\{[\s\S]*clearAdminSession\(\);[\s\S]*loading:false/);
  assert(
    loginHandler.indexOf("saveAdminAuth(auth)") > loginHandler.indexOf("'/admin/auth/mfa/verify'"),
    "Admin auth must only be persisted after MFA verification succeeds"
  );
  assert(
    loginHandler.indexOf("saveAdminAuth(auth)") > loginHandler.indexOf("fetchAdminMe(context,{suppressAuthReset:true})"),
    "Admin auth must only be persisted after /admin/me bootstrap succeeds"
  );
  assert.match(
    source,
    /if\(token&&appState\.realAdmin\.health\.online\)[\s\S]*fetchAdminMe\(context\)[\s\S]*commitAdminMe\(admin,context\)[\s\S]*else\{\s*if\(token\)clearAdminSession\(\)/
  );
  assert.match(
    source,
    /const token=sessionStorage\.getItem\(ADMIN_TOKEN_STORAGE_KEY\);\s*clearAdminSession\(\);[\s\S]*if\(token\)void revokeAdminSession\(token\)/
  );
  assert.match(
    source,
    /if\(!isAdminRequestCurrent\(context\)\)return false;\s*Object\.assign\(appState\.realAdmin\.data,data\|\|\{\}\)/
  );
  assert.match(
    source,
    /if\(!isAdminRequestCurrent\(context\)\)return;\s*raCloseModal\(\);[\s\S]*showToast\(message\);/
  );
  assert.match(
    source,
    /finally\{\s*if\(isAdminRequestCurrent\(context\)\)\{\s*delete appState\.realAdmin\.actionLocks\[lockKey\]/
  );
  assert.match(
    source,
    /if\(!isAdminGenerationCurrent\(generation\)\)return;\s*clearAdminSession\(\);\s*appState\.realAdmin\.login=\{username,loading:false/
  );
  assert.doesNotMatch(
    source.slice(source.indexOf("function renderRealDashboardPage"), source.indexOf("function renderRealMembersPage")),
    /mock fallback|summaryMockFallback\s*\?\s*demoData/i
  );
}

(async () => {
  assertSourceContracts();
  await testStale401CannotClearNewSession();
  await testStaleSuccessCannotPublishResponseState();
  await testCurrent401FailsClosed();
  await testMfaTokenBootstrapsBeforePersistence();
  console.log("Admin auth browser safety: PASS");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
