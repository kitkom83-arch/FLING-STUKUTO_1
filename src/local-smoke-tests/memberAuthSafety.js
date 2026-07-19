"use strict";

const assert = require("assert");
const fs = require("fs");
const Module = require("module");
const path = require("path");

const projectRoot = path.resolve(__dirname, "..", "..");
const portalSource = fs.readFileSync(
  path.join(projectRoot, "src", "member-portal-ui", "app.js"),
  "utf8",
);

function extractFunction(source, functionName) {
  const declaration = new RegExp(`(?:async\\s+)?function\\s+${functionName}\\s*\\(`);
  const match = declaration.exec(source);
  assert(match, `Expected ${functionName} function declaration`);

  const remainder = source.slice(match.index + match[0].length);
  const nextDeclaration = /\n(?:async\s+)?function\s+[A-Za-z_$][\w$]*\s*\(/.exec(remainder);
  const end = nextDeclaration
    ? match.index + match[0].length + nextDeclaration.index
    : source.length;
  return source.slice(match.index, end).trim();
}

function mockResponse() {
  return {
    statusCode: 200,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

async function withMocks(modulePath, mocks, callback) {
  const resolved = require.resolve(modulePath);
  const originalLoad = Module._load;
  delete require.cache[resolved];
  Module._load = function load(request, parent, isMain) {
    if (Object.prototype.hasOwnProperty.call(mocks, request)) {
      return mocks[request];
    }
    return originalLoad.call(this, request, parent, isMain);
  };
  try {
    return await callback(require(resolved));
  } finally {
    Module._load = originalLoad;
    delete require.cache[resolved];
  }
}

function responseHelpers() {
  return {
    success(res, data, statusCode = 200) {
      return res.status(statusCode).json({ success: true, data });
    },
    fail(res, message, statusCode = 400, errors = {}) {
      return res.status(statusCode).json({ success: false, message, errors });
    },
  };
}

async function testControllerFlow() {
  const signedPayloads = [];
  const updateCalls = [];
  const createdUsers = [];
  let walletEnsures = 0;
  let passwordMatches = true;
  let rejectLoginUpdate = false;
  let user = {
    id: "member-1",
    siteId: "site-1",
    phone: "0812345678",
    username: "0812345678",
    passwordHash: "hash",
    sessionVersion: 3,
    failedLoginAttempts: 0,
    lockedUntil: null,
    status: "active",
    site: { code: "PG77" },
  };
  const prisma = {
    async $transaction(callback) {
      return callback(prisma);
    },
    user: {
      async create(args) {
        createdUsers.push(args);
        return { ...user, bankAccounts: [], walletAccount: { balance: "0.00" } };
      },
      async findFirst(args) {
        assert.deepStrictEqual(args.where, {
          siteId: "site-1",
          OR: [{ phone: "0812345678" }, { username: "0812345678" }],
        });
        return user;
      },
      async update(args) {
        updateCalls.push(args);
        if (args.data.failedLoginAttempts && args.data.failedLoginAttempts.increment) {
          return { ...user, failedLoginAttempts: user.failedLoginAttempts + 1 };
        }
        return user;
      },
      async updateMany(args) {
        updateCalls.push(args);
        const lockIsActive = user.lockedUntil && user.lockedUntil > new Date();
        return { count: user.status === "active" && !lockIsActive && !rejectLoginUpdate ? 1 : 0 };
      },
    },
  };
  const mocks = {
    jsonwebtoken: {
      sign(payload) {
        signedPayloads.push(payload);
        return "signed-token";
      },
    },
    "../config/prisma": prisma,
    "../config/env": {
      memberJwt: {
        secret: "test-secret",
        expiresIn: "15m",
        issuer: "test-issuer",
        audience: "test-audience",
        algorithm: "HS256",
      },
      auth: { maxFailedAttempts: 5, lockoutMinutes: 15 },
    },
    "../utils/response": responseHelpers(),
    "../utils/password": {
      async hashPassword() {
        return "new-hash";
      },
      async verifyPassword() {
        return passwordMatches;
      },
    },
    "../services/wallet.service": {
      async ensureWallet() {
        walletEnsures += 1;
      },
      async getWalletSummary() {
        return { balance: "0.00", currency: "THB" };
      },
    },
    "../services/member.service": {
      publicMemberUser(row) {
        return {
          id: row.id,
          siteId: row.siteId,
          phoneMasked: "******5678",
          status: row.status,
        };
      },
    },
  };

  await withMocks("../controllers/auth.controller", mocks, async (controller) => {
    const registerResponse = mockResponse();
    await controller.register(
      {
        siteId: "site-1",
        body: {
          phone: "0812345678",
          username: "0812345678",
          password: "secret-password",
          bank_code: "KBANK",
          bank_account_number: "1234567890",
          bank_account_name: "Test Member",
          referral_source: "",
          accept_bonus: false,
          accept_terms: true,
        },
      },
      registerResponse,
    );
    assert.strictEqual(registerResponse.statusCode, 201);
    assert.strictEqual(registerResponse.body.success, true);
    assert.strictEqual(registerResponse.body.data.user.phone, undefined);
    assert.strictEqual(registerResponse.body.data.user.phoneMasked, "******5678");
    assert.deepStrictEqual(createdUsers[0].data.walletAccount.create, {
      siteId: "site-1",
      balance: "0.00",
      currency: "THB",
    });
    assert.strictEqual(createdUsers[0].data.bankAccounts.create.status, "pending");
    assert.deepStrictEqual(signedPayloads[0], {
      sub: "member-1",
      type: "member",
      siteId: "site-1",
      siteCode: "PG77",
      sv: 3,
    });
    assert.strictEqual(Object.hasOwn(signedPayloads[0], "phone"), false);

    const loginResponse = mockResponse();
    await controller.login(
      { siteId: "site-1", body: { phone: "0812345678", password: "secret-password" } },
      loginResponse,
    );
    assert.strictEqual(loginResponse.body.success, true);
    assert.strictEqual(walletEnsures, 1);
    assert.ok(updateCalls.some((call) =>
      call.where.siteId === "site-1" &&
      call.where.status === "active" &&
      call.data.failedLoginAttempts === 0 &&
      call.data.lockedUntil === null &&
      call.data.lastFailedLoginAt === null
    ));

    passwordMatches = false;
    user = { ...user, failedLoginAttempts: 4 };
    const failedResponse = mockResponse();
    await controller.login(
      { siteId: "site-1", body: { phone: "0812345678", password: "wrong-password" } },
      failedResponse,
    );
    assert.deepStrictEqual(failedResponse.body, {
      success: false,
      message: "Invalid credentials",
      errors: {},
    });
    assert.ok(updateCalls.some((call) => call.data.lockedUntil instanceof Date));

    passwordMatches = true;
    user = { ...user, lockedUntil: new Date(Date.now() - 1_000) };
    const expiredLockResponse = mockResponse();
    await controller.login(
      { siteId: "site-1", body: { phone: "0812345678", password: "secret-password" } },
      expiredLockResponse,
    );
    assert.strictEqual(expiredLockResponse.body.success, true);
    assert.ok(updateCalls.some((call) =>
      call.data.failedLoginAttempts === 0 &&
      call.data.lockedUntil === null &&
      call.data.lastFailedLoginAt === null
    ));

    user = { ...user, lockedUntil: new Date(Date.now() + 60_000) };
    const activeLockResponse = mockResponse();
    await controller.login(
      { siteId: "site-1", body: { phone: "0812345678", password: "secret-password" } },
      activeLockResponse,
    );
    assert.strictEqual(activeLockResponse.statusCode, 401);
    assert.strictEqual(activeLockResponse.body.message, "Invalid credentials");
    assert.strictEqual(walletEnsures, 2);

    user = { ...user, lockedUntil: null };
    rejectLoginUpdate = true;
    const concurrentLockResponse = mockResponse();
    await controller.login(
      { siteId: "site-1", body: { phone: "0812345678", password: "secret-password" } },
      concurrentLockResponse,
    );
    assert.deepStrictEqual(concurrentLockResponse.body, {
      success: false,
      message: "Invalid credentials",
      errors: {},
    });
    assert.strictEqual(walletEnsures, 2);
    rejectLoginUpdate = false;

    const meResponse = mockResponse();
    await controller.me({ siteId: "site-1", user }, meResponse);
    assert.strictEqual(meResponse.body.data.user.phone, undefined);
    assert.strictEqual(meResponse.body.data.user.phoneMasked, "******5678");

    const logoutResponse = mockResponse();
    await controller.logout({ user: { id: "member-1" } }, logoutResponse);
    assert.deepStrictEqual(logoutResponse.body, {
      success: true,
      data: { revoked: true },
    });
    assert.ok(updateCalls.some((call) =>
      call.where.id === "member-1" &&
      call.data.sessionVersion &&
      call.data.sessionVersion.increment === 1
    ));
  });
}

async function testAuthMiddleware() {
  let payload = { sub: "member-1", type: "member", siteId: "site-1", sv: 4 };
  let verifyArgs;
  const user = { id: "member-1", siteId: "site-1", status: "active", sessionVersion: 4 };
  const mocks = {
    jsonwebtoken: {
      verify(token, secret, options) {
        verifyArgs = { token, secret, options };
        return payload;
      },
    },
    "../config/env": {
      isProduction: true,
      memberJwt: {
        secret: "test-secret",
        issuer: "test-issuer",
        audience: "test-audience",
        algorithm: "HS256",
      },
    },
    "../config/prisma": {
      user: {
        async findFirst(args) {
          assert.deepStrictEqual(args.where, { id: "member-1", siteId: "site-1" });
          return user;
        },
      },
    },
    "../utils/response": responseHelpers(),
  };

  await withMocks("../middleware/auth", mocks, async (auth) => {
    let nextCalls = 0;
    const allowedRequest = {
      headers: { authorization: "Bearer token" },
      siteId: "site-1",
    };
    await auth(allowedRequest, mockResponse(), () => {
      nextCalls += 1;
    });
    assert.strictEqual(nextCalls, 1);
    assert.strictEqual(allowedRequest.user, user);
    assert.deepStrictEqual(verifyArgs, {
      token: "token",
      secret: "test-secret",
      options: {
        algorithms: ["HS256"],
        issuer: "test-issuer",
        audience: "test-audience",
      },
    });

    payload = { ...payload, sv: 3 };
    const staleResponse = mockResponse();
    await auth(
      { headers: { authorization: "Bearer token" }, siteId: "site-1" },
      staleResponse,
      () => {
        throw new Error("stale session was accepted");
      },
    );
    assert.strictEqual(staleResponse.statusCode, 401);

    payload = { ...payload, sv: undefined };
    const missingResponse = mockResponse();
    await auth(
      { headers: { authorization: "Bearer token" }, siteId: "site-1" },
      missingResponse,
      () => {
        throw new Error("missing session version was accepted");
      },
    );
    assert.strictEqual(missingResponse.statusCode, 401);

    payload = { ...payload, siteId: "site-2", sv: 4 };
    const mismatchResponse = mockResponse();
    await auth(
      { headers: { authorization: "Bearer token" }, siteId: "site-1" },
      mismatchResponse,
      () => {
        throw new Error("site mismatch was accepted");
      },
    );
    assert.deepStrictEqual(mismatchResponse.body, {
      success: false,
      message: "Token site mismatch",
      errors: {},
    });
  });
}

async function testMemberMasking() {
  await withMocks(
    "../services/member.service",
    {
      "../config/prisma": {},
      "./adminLog.service": { logAdminAction() {} },
      "../utils/query": { cleanSearch() {}, pagination() {} },
      "../utils/money": { toDecimal() {} },
    },
    async ({ maskPhone, publicMemberUser, publicUser }) => {
      assert.strictEqual(maskPhone("0812345678"), "******5678");
      const row = {
        id: "member-1",
        siteId: "site-1",
        username: "0812345678",
        phone: "0812345678",
        status: "active",
      };
      const result = publicMemberUser(row);
      assert.strictEqual(result.phone, undefined);
      assert.strictEqual(result.phoneMasked, "******5678");
      assert.strictEqual(result.username, "******5678");
      assert.doesNotMatch(JSON.stringify(result), /0812345678/);
      assert.strictEqual(publicUser(row).phone, "0812345678");
      assert.strictEqual(publicUser(row).username, "0812345678");
    },
  );

  const rows = [{
    id: "bank-1",
    siteId: "site-1",
    userId: "member-1",
    bankCode: "KBANK",
    accountNumber: "1234567890",
    accountName: "Test Member",
    status: "pending",
  }];
  await withMocks(
    "../services/bankAccount.service",
    {
      "../config/prisma": {
        userBankAccount: {
          async findMany() {
            return rows;
          },
          async create() {
            return rows[0];
          },
        },
      },
      "./adminLog.service": { logAdminAction() {} },
    },
    async ({ listUserBankAccounts, createUserBankAccount }) => {
      const listed = await listUserBankAccounts("member-1", "site-1");
      assert.strictEqual(listed[0].accountNumber, undefined);
      assert.strictEqual(listed[0].accountNumberMasked, "******7890");
      const created = await createUserBankAccount("member-1", "site-1", {
        bank_code: "KBANK",
        bank_account_number: "1234567890",
        bank_account_name: "Test Member",
      });
      assert.strictEqual(created.accountNumber, undefined);
      assert.strictEqual(created.accountNumberMasked, "******7890");
    },
  );
}

function testMemberPortalAuthBoundary() {
  const source = fs.readFileSync(path.join(projectRoot, "src", "member-portal-ui", "app.js"), "utf8");
  const registerFlow = source.slice(
    source.indexOf("async function submitRegisterMember"),
    source.indexOf("async function logoutMember"),
  );
  assert.doesNotMatch(source, /registerEmail/);
  assert.doesNotMatch(source, /demo(Login|User|Session|Token|Auth)/i);
  assert.doesNotMatch(source, /mock(Login|Session|Auth)/i);
  assert.match(
    source,
    /function apiPost\(path, body, authContext, options = \{\}\) \{[\s\S]+apiRequest\("POST", path, body, \{ \.\.\.options, authContext \}\)/
  );
  assert.match(source, /await apiRequest\("POST", "\/auth\/logout", \{\}, \{/);
  assert.match(source, /if \(!token\) throw new Error/);
  assert.match(registerFlow, /catch \(error\) \{[\s\S]+failAuthenticationAttempt\(authenticationAttempt, error\)/);
}

async function testMemberPortalBootstrapFailsClosed() {
  const source = fs.readFileSync(path.join(projectRoot, "src", "member-portal-ui", "app.js"), "utf8");
  const stateDefinition = source.slice(source.indexOf("const state = {"), source.indexOf("window.resetDemoNewsPreference"));
  const resetFlow = source.slice(
    source.indexOf("function resetAuthenticatedMemberState"),
    source.indexOf("function handleAuthExpired"),
  );
  const memberBootstrap = source.slice(
    source.indexOf("async function loadMemberData"),
    source.indexOf("async function refreshWallet"),
  );
  const startupFlow = source.slice(
    source.indexOf("async function initApp"),
    source.indexOf("initApp();"),
  );
  const withdrawFlow = source.slice(
    source.indexOf("function withdrawHtml"),
    source.indexOf("function depositModalHtml"),
  );
  const withdrawSubmitFlow = source.slice(
    source.indexOf("async function submitWithdrawRequest"),
    source.indexOf("function openWalletModal"),
  );
  const loginFlow = source.slice(
    source.indexOf("async function submitLogin"),
    source.indexOf("async function submitRegisterMember"),
  );
  const registerFlow = source.slice(
    source.indexOf("async function submitRegisterMember"),
    source.indexOf("async function logoutMember"),
  );

  assert.match(stateDefinition, /loggedIn: false/);
  assert.match(stateDefinition, /authBootstrapComplete: false/);
  assert.doesNotMatch(stateDefinition, /loggedIn:\s*(?:isLoggedIn|Boolean\(localStorage)/);
  assert.match(resetFlow, /if \(clearStoredAuth\) clearAuth\(\)/);
  assert.match(resetFlow, /state\.member = \{\}/);
  assert.match(resetFlow, /state\.bankAccounts = \[\]/);
  assert.match(resetFlow, /mock\.user\.username = "สมาชิก"/);
  assert.match(resetFlow, /mock\.user\.balance = 0/);
  assert.match(resetFlow, /mock\.user\.turnoverCurrent = 0/);
  assert.match(resetFlow, /mock\.user\.promotion = ""/);
  assert.match(resetFlow, /mock\.depositWithdrawData\.withdrawAccounts = \[\]/);
  assert.match(source, /let authenticationGeneration = 0/);
  assert.match(resetFlow, /authenticationGeneration \+= 1/);
  assert.match(loginFlow, /const authenticationAttempt = beginAuthenticationAttempt\(\)/);
  assert.match(registerFlow, /const authenticationAttempt = beginAuthenticationAttempt\(\)/);
  assert.match(memberBootstrap, /const \[memberData, walletData, bankData\] = await Promise\.all/);
  assert.match(memberBootstrap, /commitMemberBootstrap\(attempt, memberData, walletData, bankData, required\)/);
  assert.match(memberBootstrap, /if \(required\) throw error/);
  assert.match(startupFlow, /const storedToken = localStorage\.getItem\(AUTH_TOKEN_STORAGE_KEY\)/);
  assert.match(startupFlow, /beginAuthenticationAttempt\(storedToken, \{ clearStoredAuth: false \}\)/);
  assert.match(startupFlow, /await loadMemberData\(true, true, authenticationAttempt\)/);
  assert.doesNotMatch(startupFlow, /state\.loggedIn = true/);
  assert.match(withdrawFlow, /const canUseAuthenticatedWallet = state\.loggedIn && state\.authBootstrapComplete/);
  assert.match(withdrawFlow, /const walletBalance = canUseAuthenticatedWallet \? mock\.user\.balance : 0/);
  assert.match(withdrawFlow, /const canWithdraw = canUseAuthenticatedWallet && walletBalance >= depositData\(\)\.withdrawMin/);
  assert.match(withdrawSubmitFlow, /const canUseAuthenticatedWallet = state\.loggedIn && state\.authBootstrapComplete/);
  assert.match(withdrawSubmitFlow, /const walletBalance = canUseAuthenticatedWallet \? mock\.user\.balance : 0/);
  assert.match(withdrawSubmitFlow, /const canWithdraw = canUseAuthenticatedWallet && walletBalance >= depositData\(\)\.withdrawMin/);
  assert.match(withdrawSubmitFlow, /!canUseAuthenticatedWallet \? "กรุณาเข้าสู่ระบบใหม่"/);
  assert.match(withdrawSubmitFlow, /amount > walletBalance \? "จำนวนเงินมากกว่าเครดิต"/);
  assert.doesNotMatch(withdrawSubmitFlow, /amount > mock\.user\.balance/);

  for (const bootstrapError of [
    Object.assign(new Error("Authentication required"), { status: 401 }),
    Object.assign(new Error("Backend Offline"), { code: "BACKEND_OFFLINE" }),
    new Error("Invalid API configuration"),
    Object.assign(new Error("Server error"), { status: 500 }),
  ]) {
    const state = {
      loggedIn: false,
      authBootstrapPending: false,
      authBootstrapComplete: false,
      member: { username: "seeded-member" },
      bankAccounts: [{ id: "seeded-bank" }],
      walletLedger: [{ id: "seeded-ledger" }],
      gameHistory: [{ id: "seeded-game" }],
      depositHistory: [{ id: "seeded-deposit" }],
      withdrawHistory: [{ id: "seeded-withdrawal" }],
      selectedWithdrawAccount: "seeded-bank",
      form: { withdrawAccount: "seeded", withdrawAmount: "500", withdrawNote: "seeded" },
      drawerOpen: true,
      activeModal: "withdraw",
      shopPointBalance: 47,
      apiMessage: "",
    };
    const mock = {
      user: {
        username: "seeded-member",
        phone: "0800000000",
        ranking: "seeded",
        level: "seeded",
        balance: 500,
        creditDisplay: 500,
        diamonds: 47,
        commission: 10,
        turnoverCurrent: 500,
        turnoverTarget: 1000,
        promotion: "seeded",
      },
      walletQuickMenu: { balance: 500, turnoverCurrent: 500 },
      depositWithdrawData: { balance: 500, withdrawAccounts: [{ id: "seeded-bank" }] },
      profileAccounts: [{ id: "seeded-bank" }],
      shop: { pointBalance: 47 },
      randomBoxes: { pointBalance: 47 },
      wheel: { balance: 47 },
    };
    let clearAuthCalls = 0;
    const resetAuthenticatedMemberState = new Function(
      "state",
      "mock",
      "clearAuth",
      "authenticationGeneration",
      "authSubmissionOwners",
      `${resetFlow}; return resetAuthenticatedMemberState;`,
    )(state, mock, () => { clearAuthCalls += 1; }, 0, { login: 0, register: 0 });
    const initApp = new Function(
      "render",
      "checkApiHealth",
      "localStorage",
      "AUTH_TOKEN_STORAGE_KEY",
      "resetAuthenticatedMemberState",
      "beginAuthenticationAttempt",
      "failAuthenticationAttempt",
      "loadMemberData",
      "apiErrorMessage",
      "state",
      "loadPromotions",
      `${startupFlow}; return initApp;`,
    )(
      () => {},
      async () => {},
      { getItem: () => "invalid-stored-token" },
      "pg77_member_token",
      resetAuthenticatedMemberState,
      (token) => ({ generation: 1, token }),
      () => {
        resetAuthenticatedMemberState();
        return true;
      },
      async () => { throw bootstrapError; },
      (error) => error.message,
      state,
      () => {},
    );

    await initApp();

    assert.strictEqual(clearAuthCalls, 1);
    assert.strictEqual(state.loggedIn, false);
    assert.strictEqual(state.authBootstrapPending, false);
    assert.strictEqual(state.authBootstrapComplete, false);
    assert.deepStrictEqual(state.member, {});
    assert.deepStrictEqual(state.bankAccounts, []);
    assert.strictEqual(state.selectedWithdrawAccount, "");
    assert.strictEqual(mock.user.username, "สมาชิก");
    assert.strictEqual(mock.user.balance, 0);
    assert.strictEqual(mock.user.turnoverCurrent, 0);
    assert.strictEqual(mock.user.promotion, "");
    assert.deepStrictEqual(mock.depositWithdrawData.withdrawAccounts, []);
  }
}

function createDeferred() {
  let resolve;
  let reject;
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

function createMemberPortalBootstrapHarness(source) {
  const ownershipFlow = source.slice(
    source.indexOf("let authenticationGeneration = 0"),
    source.indexOf("function handleAuthExpired"),
  );
  const bootstrapFlow = source.slice(
    source.indexOf("function commitMemberBootstrap"),
    source.indexOf("async function refreshWallet"),
  );
  const storage = new Map();
  const localStorage = {
    getItem: (key) => storage.get(key) || null,
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: (key) => storage.delete(key),
  };
  const state = {
    loggedIn: false,
    authBootstrapPending: false,
    authBootstrapComplete: false,
    member: {},
    bankAccounts: [],
    walletLedger: [],
    gameHistory: [],
    depositHistory: [],
    withdrawHistory: [],
    selectedWithdrawAccount: "",
    form: { withdrawAccount: "", withdrawAmount: "", withdrawNote: "" },
    drawerOpen: false,
    activeModal: "",
    shopPointBalance: 0,
    apiMessage: "",
    loading: { member: false },
  };
  const mock = {
    user: {},
    walletQuickMenu: {},
    depositWithdrawData: { withdrawAccounts: [] },
    profileAccounts: [],
    shop: {},
    randomBoxes: {},
    wheel: {},
  };
  const ownership = new Function(
    "state",
    "mock",
    "localStorage",
    "AUTH_TOKEN_STORAGE_KEY",
    "clearAuth",
    "saveAuth",
    "apiRequest",
    `${ownershipFlow}; return {
      isAuthenticationAttemptCurrent,
      beginAuthenticationAttempt,
      activateAuthenticationToken,
      captureAuthenticationAttempt,
      failAuthenticationAttempt,
      resetAuthenticatedMemberState
    };`,
  )(
    state,
    mock,
    localStorage,
    "pg77_member_token",
    () => localStorage.removeItem("pg77_member_token"),
    (token) => localStorage.setItem("pg77_member_token", token),
    async () => {
      throw new Error("Unexpected direct API request");
    },
  );
  const pendingRequests = new Map();
  const requestKey = (token, path) => `${token}:${path}`;
  const apiGetForAuthenticationAttempt = (path, attempt) => {
    const deferred = pendingRequests.get(requestKey(attempt.token, path));
    if (!deferred) throw new Error(`Missing deferred request for ${attempt.token} ${path}`);
    return deferred.promise;
  };
  const syncMemberToMock = ({ user = {}, wallet = {} }) => {
    state.member = { ...user };
    mock.user.username = user.username || "";
    mock.user.balance = Number(wallet.balance || 0);
    mock.depositWithdrawData.balance = mock.user.balance;
  };
  const syncBankAccounts = (data) => {
    state.bankAccounts = Array.isArray(data) ? data.map((item) => ({ ...item })) : [];
    mock.depositWithdrawData.withdrawAccounts = state.bankAccounts.map((item) => ({ ...item }));
  };
  const { loadMemberData } = new Function(
    "state",
    "captureAuthenticationAttempt",
    "isAuthenticationAttemptCurrent",
    "apiGetForAuthenticationAttempt",
    "syncMemberToMock",
    "extractUserData",
    "syncBankAccounts",
    "failAuthenticationAttempt",
    "apiErrorMessage",
    "isAuthExpiredError",
    "addToast",
    "render",
    `${bootstrapFlow}; return { loadMemberData };`,
  )(
    state,
    ownership.captureAuthenticationAttempt,
    ownership.isAuthenticationAttemptCurrent,
    apiGetForAuthenticationAttempt,
    syncMemberToMock,
    (data) => data.user || data.member || data.profile || data,
    syncBankAccounts,
    ownership.failAuthenticationAttempt,
    (error) => error.message,
    () => false,
    () => {},
    () => {},
  );
  const prepareAttempt = (token) => {
    const attempt = ownership.beginAuthenticationAttempt();
    assert.strictEqual(ownership.activateAuthenticationToken(attempt, token), true);
    for (const path of ["/me", "/wallet", "/bank-accounts"]) {
      pendingRequests.set(requestKey(token, path), createDeferred());
    }
    return attempt;
  };
  const deferredFor = (token, path) => pendingRequests.get(requestKey(token, path));
  const assertUnauthenticated = () => {
    assert.strictEqual(state.loggedIn, false);
    assert.strictEqual(state.authBootstrapComplete, false);
    assert.deepStrictEqual(state.member, {});
    assert.deepStrictEqual(state.bankAccounts, []);
    assert.strictEqual(mock.user.balance, 0);
    assert.deepStrictEqual(mock.depositWithdrawData.withdrawAccounts, []);
    assert.strictEqual(state.loggedIn && state.authBootstrapComplete && mock.user.balance >= 100, false);
  };
  return {
    state,
    mock,
    ownership,
    loadMemberData,
    prepareAttempt,
    deferredFor,
    assertUnauthenticated,
  };
}

async function testMemberPortalBootstrapRejectsDeferredStaleResponses() {
  const source = fs.readFileSync(path.join(projectRoot, "src", "member-portal-ui", "app.js"), "utf8");

  {
    const harness = createMemberPortalBootstrapHarness(source);
    const attempt = harness.prepareAttempt("failed-token");
    const bootstrap = harness.loadMemberData(true, true, attempt);
    harness.deferredFor("failed-token", "/me").reject(new Error("profile unavailable"));
    await assert.rejects(bootstrap, /profile unavailable/);
    harness.deferredFor("failed-token", "/wallet").resolve({ balance: 9000 });
    harness.deferredFor("failed-token", "/bank-accounts").resolve([{ id: "stale-bank" }]);
    await Promise.resolve();
    harness.assertUnauthenticated();
  }

  {
    const harness = createMemberPortalBootstrapHarness(source);
    const attempt = harness.prepareAttempt("logout-token");
    const bootstrap = harness.loadMemberData(true, true, attempt);
    harness.ownership.resetAuthenticatedMemberState();
    harness.deferredFor("logout-token", "/me").resolve({ user: { username: "stale-member" } });
    harness.deferredFor("logout-token", "/wallet").resolve({ balance: 9000 });
    harness.deferredFor("logout-token", "/bank-accounts").resolve([{ id: "stale-bank" }]);
    assert.strictEqual(await bootstrap, false);
    harness.assertUnauthenticated();
  }

  {
    const harness = createMemberPortalBootstrapHarness(source);
    const olderAttempt = harness.prepareAttempt("older-token");
    const olderBootstrap = harness.loadMemberData(true, true, olderAttempt);
    const newerAttempt = harness.prepareAttempt("newer-token");
    const newerBootstrap = harness.loadMemberData(true, true, newerAttempt);

    harness.deferredFor("newer-token", "/me").resolve({ user: { username: "newer-member" } });
    harness.deferredFor("newer-token", "/wallet").resolve({ balance: 250 });
    harness.deferredFor("newer-token", "/bank-accounts").resolve([{ id: "newer-bank" }]);
    assert.strictEqual(await newerBootstrap, true);
    assert.strictEqual(harness.state.loggedIn, true);
    assert.strictEqual(harness.state.authBootstrapComplete, true);

    harness.deferredFor("older-token", "/me").resolve({ user: { username: "older-member" } });
    harness.deferredFor("older-token", "/wallet").resolve({ balance: 9000 });
    harness.deferredFor("older-token", "/bank-accounts").resolve([{ id: "older-bank" }]);
    assert.strictEqual(await olderBootstrap, false);
    assert.strictEqual(harness.state.member.username, "newer-member");
    assert.strictEqual(harness.mock.user.balance, 250);
    assert.deepStrictEqual(harness.state.bankAccounts, [{ id: "newer-bank" }]);
    assert.strictEqual(harness.state.loggedIn, true);
    assert.strictEqual(harness.state.authBootstrapComplete, true);
  }
}

function createDeferred() {
  let resolve;
  let reject;
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

async function testAuthenticatedRequestOwnershipRaces() {
  {
    let generation = 1;
    let token = "old-token";
    let resets = 0;
    const response = createDeferred();
    const apiRequest = new Function(
      "fetch",
      "captureAuthenticatedRequestContext",
      "isAuthExpiredError",
      "handleAuthExpired",
      "API_BASE_URL",
      "stripSensitiveData",
      `${extractFunction(portalSource, "apiRequest")}; return apiRequest;`,
    )(
      () => response.promise,
      () => ({ generation: 1, token: "old-token" }),
      (error) => error.status === 401,
      (context) => {
        if (context.generation === generation && context.token === token) resets += 1;
      },
      "/api",
      (value) => value,
    );

    const request = apiRequest("GET", "/me");
    generation = 2;
    token = "new-token";
    response.resolve({
      ok: false,
      status: 401,
      headers: { get: () => "application/json" },
      json: async () => ({ success: false, message: "Unauthorized" }),
    });
    await assert.rejects(request, /Unauthorized/);
    assert.strictEqual(resets, 0, "a stale 401 must not expire a newer session");
  }

  {
    const historyResponse = createDeferred();
    let current = true;
    const state = {
      loggedIn: true,
      gameHistory: [{ id: "new-account-history" }],
      apiMessage: "",
      loading: {},
    };
    const loadGameHistory = new Function(
      "state",
      "beginAuthenticatedRequest",
      "apiGet",
      "isAuthenticatedRequestCurrent",
      "asArray",
      "normalizeGameHistory",
      "finishAuthenticatedRequest",
      "render",
      "apiErrorMessage",
      "isAuthExpiredError",
      "addToast",
      `${extractFunction(portalSource, "loadGameHistory")}; return loadGameHistory;`,
    )(
      state,
      () => ({ generation: 1, token: "old-token", loadingKey: "gameHistory" }),
      () => historyResponse.promise,
      () => current,
      (value) => value,
      (value) => value,
      () => current,
      () => {},
      (error) => error.message,
      () => false,
      () => {},
    );

    const request = loadGameHistory(true);
    current = false;
    historyResponse.resolve([{ id: "old-account-history" }]);
    assert.strictEqual(await request, false);
    assert.deepStrictEqual(
      state.gameHistory,
      [{ id: "new-account-history" }],
      "stale history must not overwrite newer account state",
    );
  }

  for (const outcome of ["success", "failure"]) {
    const withdrawalResponse = createDeferred();
    let current = true;
    const state = {
      loggedIn: true,
      authBootstrapComplete: true,
      loading: {},
      form: { withdrawAmount: "100", withdrawNote: "", withdrawAccount: "" },
      errors: { withdraw: "" },
      selectedWithdrawAccount: "bank-1",
      lastWithdraw: { id: "new-account-withdrawal" },
      withdrawHistory: [{ id: "new-account-history" }],
      activeModal: "new-account-modal",
    };
    const mock = { user: { balance: 500 } };
    const effects = [];
    const submitWithdrawRequest = new Function(
      "state",
      "mock",
      "moneySubmissionIdempotency",
      "beginAuthenticatedRequest",
      "finishAuthenticatedRequest",
      "depositData",
      "render",
      "apiPost",
      "isAuthenticatedRequestCurrent",
      "normalizeWithdraw",
      "loadWithdrawals",
      "loadWallet",
      "addToast",
      "apiErrorMessage",
      "isAuthExpiredError",
      `${extractFunction(portalSource, "submitWithdrawRequest")}; return submitWithdrawRequest;`,
    )(
      state,
      mock,
      {
        acquire: () => ({ key: "withdrawal-auth-safety", fingerprint: "withdrawal-fingerprint" }),
        accepted: () => {},
        failed: () => {},
      },
      () => ({ generation: 1, token: "old-token", loadingKey: "withdrawSubmit" }),
      () => current,
      () => ({
        withdrawMin: 20,
        withdrawAccounts: [{ id: "bank-1", bank: "BANK", owner: "OLD", masked: "***1" }],
      }),
      () => effects.push("render"),
      () => withdrawalResponse.promise,
      () => current,
      (value) => value,
      async () => effects.push("load-withdrawals"),
      async () => effects.push("load-wallet"),
      (message) => effects.push(`toast:${message}`),
      (error) => error.message,
      () => false,
    );

    const request = submitWithdrawRequest();
    current = false;
    state.loggedIn = false;
    state.authBootstrapComplete = false;
    if (outcome === "success") {
      withdrawalResponse.resolve({ id: "old-withdrawal", status: "pending" });
    } else {
      withdrawalResponse.reject(new Error("old failure"));
    }
    await request;
    assert.deepStrictEqual(state.lastWithdraw, { id: "new-account-withdrawal" });
    assert.deepStrictEqual(state.withdrawHistory, [{ id: "new-account-history" }]);
    assert.strictEqual(state.activeModal, "new-account-modal");
    assert.strictEqual(
      effects.some((effect) => effect.startsWith("toast:") || effect.startsWith("load-")),
      false,
      `stale withdrawal ${outcome} must not produce authenticated effects`,
    );
  }
}

async function testDepositRequestOwnershipRaces() {
  {
    const authContext = { generation: 7, token: "member-token" };
    let forwardedContext;
    const createDepositRequest = new Function(
      "apiPost",
      "apiDepositChannel",
      "normalizeDeposit",
      "moneySubmissionIdempotency",
      `${extractFunction(portalSource, "createDepositRequest")}; return createDepositRequest;`,
    )(
      async (path, body, context, options) => {
        assert.strictEqual(path, "/deposits");
        assert.strictEqual(body.amount, "100");
        assert.strictEqual(options.headers["Idempotency-Key"], "deposit-auth-safety");
        forwardedContext = context;
        return { deposit: { id: "deposit-1" } };
      },
      (channel) => channel,
      (value) => value,
      {
        acquire: () => ({ key: "deposit-auth-safety", fingerprint: "deposit-fingerprint" }),
        accepted: () => {},
        failed: () => {},
      },
    );

    await createDepositRequest("bank_transfer", 100, "test", authContext);
    assert.strictEqual(
      forwardedContext,
      authContext,
      "deposit API calls must use the initiating authentication context",
    );
  }

  const cases = [
    {
      functionName: "submitDepositSuccess",
      invoke: (submission) => submission("โอนผ่านธนาคาร", "100"),
    },
    {
      functionName: "simulateQrPaid",
      invoke: (submission) => submission(),
    },
    {
      functionName: "submitSlipDeposit",
      invoke: (submission) => submission(),
    },
  ];

  for (const testCase of cases) {
    for (const outcome of ["success", "failure", "refresh-invalidation"]) {
      const depositResponse = createDeferred();
      const depositRefresh = createDeferred();
      let current = true;
      const effects = [];
      const initiatingContext = { generation: 1, token: "old-token" };
      let forwardedContext;
      const state = {
        loggedIn: true,
        authBootstrapComplete: true,
        loading: {},
        form: {
          depositPromo: "ไม่รับโปรโมชั่น",
          qrAmount: "100",
          slipAmount: "100",
          slipOwnBank: "old-own-bank",
          slipTargetBank: "old-target-bank",
          slipUploaded: true,
        },
        errors: {
          depositAmount: "",
          walletAmount: "",
          qr: "",
          slip: {},
        },
        qrPaymentRef: "old-qr-ref",
        lastDeposit: { id: "new-account-deposit" },
        lastDepositTicket: { ref: "new-account-ticket" },
        depositHistory: [{ id: "new-account-history" }],
        activeModal: "new-account-modal",
      };
      const submission = new Function(
        "state",
        "beginAuthenticatedRequest",
        "finishAuthenticatedRequest",
        "render",
        "createDepositRequest",
        "isAuthenticatedRequestCurrent",
        "loadDeposits",
        "addToast",
        "apiErrorMessage",
        "isAuthExpiredError",
        "transactionRef",
        "nowText",
        `${extractFunction(portalSource, testCase.functionName)}; return ${testCase.functionName};`,
      )(
        state,
        () => {
          state.loading.depositSubmit = true;
          return initiatingContext;
        },
        () => {
          if (!current) return false;
          state.loading.depositSubmit = false;
          return true;
        },
        () => effects.push("render"),
        (...args) => {
          forwardedContext = args[3];
          return depositResponse.promise;
        },
        () => current,
        async () => {
          effects.push("load-deposits");
          if (outcome === "refresh-invalidation") await depositRefresh.promise;
        },
        (message) => effects.push(`toast:${message}`),
        (error) => error.message,
        () => false,
        () => "old-reference",
        () => "old-time",
      );

      const request = testCase.invoke(submission);
      assert.strictEqual(
        forwardedContext,
        initiatingContext,
        `${testCase.functionName} must forward its authentication context`,
      );

      if (outcome === "refresh-invalidation") {
        depositResponse.resolve({ id: "old-account-deposit", status: "pending" });
        await new Promise((resolve) => setImmediate(resolve));
        assert.ok(
          effects.includes("load-deposits"),
          `${testCase.functionName} must reach its guarded history refresh`,
        );
      } else {
        current = false;
        if (outcome === "success") {
          depositResponse.resolve({ id: "old-account-deposit", status: "pending" });
        } else {
          depositResponse.reject(new Error("old account failure"));
        }
      }

      current = false;
      state.loggedIn = false;
      state.authBootstrapComplete = false;
      state.loading.depositSubmit = true;
      state.lastDeposit = { id: "new-account-deposit" };
      state.lastDepositTicket = { ref: "new-account-ticket" };
      state.depositHistory = [{ id: "new-account-history" }];
      state.activeModal = "new-account-modal";
      state.errors.depositAmount = "new-account-error";
      state.errors.qr = "new-account-qr-error";
      state.errors.slip = { amount: "new-account-slip-error" };
      const effectsBeforeInvalidation = effects.slice();
      depositRefresh.resolve();
      await request;

      assert.deepStrictEqual(state.lastDeposit, { id: "new-account-deposit" });
      assert.deepStrictEqual(state.lastDepositTicket, { ref: "new-account-ticket" });
      assert.deepStrictEqual(state.depositHistory, [{ id: "new-account-history" }]);
      assert.strictEqual(state.activeModal, "new-account-modal");
      assert.strictEqual(state.errors.depositAmount, "new-account-error");
      assert.strictEqual(state.errors.qr, "new-account-qr-error");
      assert.deepStrictEqual(state.errors.slip, { amount: "new-account-slip-error" });
      assert.strictEqual(
        state.loading.depositSubmit,
        true,
        `stale ${testCase.functionName} cleanup must not clear a newer submission`,
      );
      assert.deepStrictEqual(
        effects,
        effectsBeforeInvalidation,
        `stale ${testCase.functionName} ${outcome} must not produce UI effects`,
      );
    }
  }
}

async function testAuthenticationSubmissionLoadingOwnership() {
  async function exercise(functionName, loadingKey) {
    let generation = 0;
    const authSubmissionOwners = { login: 0, register: 0 };
    const state = {
      loading: { login: false, register: false },
      errors: { login: {}, register: {} },
      form: {
        registerPhone: "0812345678",
        registerPassword: "StrongPass123!",
        registerBank: "KBANK",
        registerAccount: "1234567890",
        registerName: "Test Member",
        registerSource: "",
        registerBonus: "ไม่รับโบนัส",
        registerAccepted: true,
      },
    };
    const requests = [];
    const apiRequest = () => {
      const request = createDeferred();
      requests.push(request);
      return request.promise;
    };
    const submission = new Function(
      "state",
      "authSubmissionOwners",
      "beginAuthenticationAttempt",
      "apiRequest",
      "extractAuthToken",
      "activateAuthenticationToken",
      "loadMemberData",
      "isAuthenticationAttemptCurrent",
      "failAuthenticationAttempt",
      "apiErrorMessage",
      "render",
      "addToast",
      `${extractFunction(portalSource, functionName)}; return ${functionName};`,
    )(
      state,
      authSubmissionOwners,
      () => ({ generation: ++generation, token: "" }),
      apiRequest,
      () => "",
      () => false,
      async () => false,
      () => false,
      () => true,
      (error) => error.message,
      () => {},
      () => {},
    );
    const invoke = () => functionName === "submitLogin"
      ? submission("0812345678", "bad-password")
      : submission();

    const failed = invoke();
    requests[0].reject(new Error("invalid credentials"));
    await failed;
    assert.strictEqual(state.loading[loadingKey], false, `${loadingKey} failure must permit retry`);

    const older = invoke();
    state.loading[loadingKey] = false;
    authSubmissionOwners[loadingKey] = 0;
    const newer = invoke();
    requests[1].reject(new Error("old attempt failed"));
    await older;
    assert.strictEqual(
      state.loading[loadingKey],
      true,
      `older ${loadingKey} cleanup must not clear newer loading state`,
    );
    requests[2].reject(new Error("new attempt failed"));
    await newer;
    assert.strictEqual(state.loading[loadingKey], false);
  }

  await exercise("submitLogin", "login");
  await exercise("submitRegisterMember", "register");
}

function testAuthRateLimitBoundary() {
  const source = fs.readFileSync(path.join(projectRoot, "src", "app.js"), "utf8");
  assert.match(
    source,
    /const authRateLimit = createRateLimit\(\{ windowMs: 15 \* 60_000, max: 10, keyPrefix: "auth" \}\);/,
  );
  assert.match(
    source,
    /"\/api\/auth\/register",\s*"\/api\/auth\/login",?\s*\],\s*authRateLimit,/,
  );
  assert.doesNotMatch(source, /"\/api\/auth\/logout"[^\n]*authRateLimit/);
}

async function main() {
  await testControllerFlow();
  await testAuthMiddleware();
  await testMemberMasking();
  testMemberPortalAuthBoundary();
  await testMemberPortalBootstrapFailsClosed();
  await testMemberPortalBootstrapRejectsDeferredStaleResponses();
  await testAuthenticatedRequestOwnershipRaces();
  await testDepositRequestOwnershipRaces();
  await testAuthenticationSubmissionLoadingOwnership();
  testAuthRateLimitBoundary();
  console.log("[member-auth-safety] PASS");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
