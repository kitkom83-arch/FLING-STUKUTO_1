const assert = require("assert");
const fs = require("fs");
const path = require("path");
const jwt = require("jsonwebtoken");

process.env.NODE_ENV = "test";
process.env.APP_ENV = "test";
process.env.MEMBER_JWT_SECRET = "member-test-secret-that-is-long-enough-123";
process.env.ADMIN_JWT_SECRET = "admin-test-secret-that-is-distinct-456";
process.env.AUTH_MAX_FAILED_ATTEMPTS = "3";
process.env.AUTH_LOCKOUT_MINUTES = "15";

const prismaPath = require.resolve("../config/prisma");
const passwordPath = require.resolve("../utils/password");
const adminLogPath = require.resolve("../services/adminLog.service");
const schedulePath = require.resolve("../services/adminWorkSchedule.service");
const controllerPath = require.resolve("../controllers/admin.controller");
const middlewarePath = require.resolve("../middleware/adminAuth");

const baseAdmin = {
  id: "admin_1",
  username: "admin",
  role: "owner",
  status: "active",
  passwordHash: "stored-hash",
  mfaCodeHash: "stored-mfa-hash",
  mfaChallengeVersion: 7,
  sessionVersion: 4,
  failedLoginAttempts: 0,
  lockedUntil: null,
  lastFailedLoginAt: null,
  lastLoginAt: null,
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
};

let admin = { ...baseAdmin };
let verifyResult = false;

function applyAdminUpdate(data) {
  for (const [key, value] of Object.entries(data)) {
    if (value && typeof value === "object" && Object.prototype.hasOwnProperty.call(value, "increment")) {
      admin[key] = (admin[key] || 0) + value.increment;
    } else {
      admin[key] = value;
    }
  }
  return { ...admin };
}

const prismaMock = {
  admin: {
    findUnique: async ({ where }) => (where.id === admin.id || where.username === admin.username ? { ...admin } : null),
    update: async ({ data }) => applyAdminUpdate(data),
    updateMany: async ({ where, data }) => {
      const lockAllowsLogin = !where.OR || !admin.lockedUntil || admin.lockedUntil <= where.OR[1].lockedUntil.lte;
      const sessionMatches = where.sessionVersion === undefined || admin.sessionVersion === where.sessionVersion;
      const challengeMatches =
        where.mfaChallengeVersion === undefined || admin.mfaChallengeVersion === where.mfaChallengeVersion;
      if (
        where.id !== admin.id ||
        admin.status !== where.status ||
        !lockAllowsLogin ||
        !sessionMatches ||
        !challengeMatches
      ) return { count: 0 };
      applyAdminUpdate(data);
      return { count: 1 };
    },
  },
  $transaction: async (callback) => callback({ admin: prismaMock.admin }),
};

require.cache[prismaPath] = { id: prismaPath, filename: prismaPath, loaded: true, exports: prismaMock };
require.cache[passwordPath] = {
  id: passwordPath,
  filename: passwordPath,
  loaded: true,
  exports: {
    hashPassword: async () => "unused",
    verifyPassword: async () => verifyResult,
  },
};
require.cache[adminLogPath] = {
  id: adminLogPath,
  filename: adminLogPath,
  loaded: true,
  exports: { logAdminAction: async () => ({}), listAdminLogs: async () => [] },
};
require.cache[schedulePath] = {
  id: schedulePath,
  filename: schedulePath,
  loaded: true,
  exports: {
    auditLoginBlockedOutsideSchedule: async () => {},
    checkAdminLoginSchedule: async () => ({ allowed: true, reason: "owner_bypass" }),
  },
};
delete require.cache[controllerPath];
delete require.cache[middlewarePath];

const controller = require("../controllers/admin.controller");
const adminAuth = require("../middleware/adminAuth");
const env = require("../config/env");

function response() {
  return {
    statusCode: 200,
    payload: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.payload = payload;
      return this;
    },
  };
}

function request(body = {}) {
  return {
    body,
    siteId: "site_1",
    headers: { "user-agent": "admin-auth-safety" },
  };
}

function assertGenericFailure(res, label) {
  assert.strictEqual(res.statusCode, 400, `${label} status`);
  assert.deepStrictEqual(res.payload.errors, {}, `${label} error envelope`);
  assert.strictEqual(res.payload.success, false, `${label} success flag`);
  assert.strictEqual(res.payload.message, "Invalid admin credentials", `${label} generic message`);
  assert(!JSON.stringify(res.payload).includes("passwordHash"), `${label} must not expose credential state`);
}

async function login(body) {
  const res = response();
  await controller.login(request(body), res);
  return res;
}

async function authenticate(token) {
  const req = { headers: { authorization: `Bearer ${token}` } };
  const res = response();
  let nextCalled = false;
  await adminAuth(req, res, () => {
    nextCalled = true;
  });
  return { req, res, nextCalled };
}

async function verifyMfa(challengeToken, code = "123456") {
  const res = response();
  await controller.verifyMfa(request({ challengeToken, code }), res);
  return res;
}

async function captureError(callback) {
  try {
    await callback();
  } catch (error) {
    return error;
  }
  assert.fail("Expected request to fail");
}

async function main() {
  admin = { ...baseAdmin };
  verifyResult = false;

  assertGenericFailure(await login({ password: "secret" }), "missing username");
  assertGenericFailure(await login({ username: "missing", password: "secret" }), "unknown admin");
  assertGenericFailure(await login({ username: "admin", password: "wrong" }), "wrong password");
  assert.strictEqual(admin.failedLoginAttempts, 1, "failed login must persist its attempt");

  await login({ username: "admin", password: "wrong" });
  await login({ username: "admin", password: "wrong" });
  assert.strictEqual(admin.failedLoginAttempts, 3, "lockout threshold must be persisted transactionally");
  assert(admin.lockedUntil instanceof Date && admin.lockedUntil > new Date(), "threshold must set a future lock");

  verifyResult = true;
  assertGenericFailure(await login({ username: "admin", password: "correct" }), "locked admin");

  admin = { ...baseAdmin, failedLoginAttempts: 2, lastFailedLoginAt: new Date(), lockedUntil: null };
  const success = await login({ username: "admin", password: "correct" });
  assert.strictEqual(success.statusCode, 200, "persistent admin login must succeed");
  assert.strictEqual(success.payload.success, true, "login success envelope");
  assert.strictEqual(success.payload.data.localDemo, false, "demo authentication must stay disabled");
  assert.strictEqual(success.payload.data.mfaRequired, true, "password login must require MFA");
  assert.strictEqual(success.payload.data.mfaConfigured, true, "configured MFA must be reported");
  assert(success.payload.data.mfaChallengeToken, "password login must issue a signed MFA challenge");
  assert.strictEqual(admin.failedLoginAttempts, 0, "successful login must reset failed attempts");
  assert.strictEqual(admin.lockedUntil, null, "successful login must clear lockout");

  const token = success.payload.data.token;
  const claims = jwt.verify(token, env.adminJwt.secret, {
    algorithms: [env.adminJwt.algorithm],
    issuer: env.adminJwt.issuer,
    audience: env.adminJwt.audience,
  });
  assert.strictEqual(claims.type, "admin", "token must use the admin token type");
  assert.strictEqual(claims.sub, admin.id, "token subject must be the persistent admin");
  assert.strictEqual(claims.sv, admin.sessionVersion, "token must carry the revocation version");
  assert.deepStrictEqual(claims.amr, ["pwd"], "password token must not claim MFA");

  verifyResult = false;
  const invalidCode = await captureError(() => verifyMfa(success.payload.data.mfaChallengeToken, "000000"));
  assert.strictEqual(invalidCode.statusCode, 401, "invalid MFA code must fail closed");
  assert.strictEqual(admin.mfaChallengeVersion, 7, "invalid MFA code must not consume the challenge");

  verifyResult = true;
  const verified = await verifyMfa(success.payload.data.mfaChallengeToken);
  assert.strictEqual(verified.payload.data.mfaVerified, true, "valid MFA must return a verified token");
  assert.strictEqual(admin.mfaChallengeVersion, 8, "successful MFA must consume the challenge");
  const verifiedClaims = jwt.verify(verified.payload.data.token, env.adminJwt.secret, {
    algorithms: [env.adminJwt.algorithm],
    issuer: env.adminJwt.issuer,
    audience: env.adminJwt.audience,
  });
  assert.deepStrictEqual(verifiedClaims.amr, ["pwd", "mfa"], "verified token must carry trusted MFA evidence");
  assert(Number.isInteger(verifiedClaims.mfaAt), "verified token must carry trusted MFA time");
  assert.strictEqual(verifiedClaims.auth_time, verifiedClaims.mfaAt, "trusted MFA times must agree");

  const replay = await captureError(() => verifyMfa(success.payload.data.mfaChallengeToken));
  assert.strictEqual(replay.statusCode, 401, "consumed challenge replay must fail closed");

  const staleChallenge = jwt.sign(
    {
      sub: admin.id,
      type: "admin_mfa_challenge",
      siteId: "site_1",
      sv: admin.sessionVersion,
      cv: admin.mfaChallengeVersion - 1,
      amr: ["pwd"],
    },
    env.adminJwt.secret,
    {
      expiresIn: "5m",
      issuer: env.adminJwt.issuer,
      audience: env.adminJwt.audience,
      algorithm: env.adminJwt.algorithm,
    }
  );
  const stale = await captureError(() => verifyMfa(staleChallenge));
  assert.strictEqual(stale.statusCode, 401, "stale challenge version must fail closed");

  const expiredChallenge = jwt.sign(
    {
      sub: admin.id,
      type: "admin_mfa_challenge",
      siteId: "site_1",
      sv: admin.sessionVersion,
      cv: admin.mfaChallengeVersion,
    },
    env.adminJwt.secret,
    {
      expiresIn: -1,
      issuer: env.adminJwt.issuer,
      audience: env.adminJwt.audience,
      algorithm: env.adminJwt.algorithm,
    }
  );
  const expired = await captureError(() => verifyMfa(expiredChallenge));
  assert.strictEqual(expired.statusCode, 401, "expired challenge must fail closed");

  admin.mfaChallengeVersion = 9;
  const concurrentChallenge = jwt.sign(
    {
      sub: admin.id,
      type: "admin_mfa_challenge",
      siteId: "site_1",
      sv: admin.sessionVersion,
      cv: admin.mfaChallengeVersion,
      amr: ["pwd"],
    },
    env.adminJwt.secret,
    {
      expiresIn: "5m",
      issuer: env.adminJwt.issuer,
      audience: env.adminJwt.audience,
      algorithm: env.adminJwt.algorithm,
    }
  );
  const concurrent = await Promise.allSettled([
    verifyMfa(concurrentChallenge),
    verifyMfa(concurrentChallenge),
  ]);
  assert.strictEqual(
    concurrent.filter((result) => result.status === "fulfilled").length,
    1,
    "concurrent challenge consumption must have one winner"
  );
  assert.strictEqual(
    concurrent.filter((result) => result.status === "rejected").length,
    1,
    "concurrent challenge consumption must reject the loser"
  );

  const accepted = await authenticate(token);
  assert.strictEqual(accepted.nextCalled, true, "current persistent token must authenticate");
  assert.strictEqual(accepted.req.admin.id, admin.id, "middleware must attach the persistent admin");

  const logoutRes = response();
  await controller.logout({ admin: { ...admin } }, logoutRes);
  assert.strictEqual(logoutRes.payload.data.revoked, true, "logout must report revocation");
  assert.strictEqual(admin.sessionVersion, baseAdmin.sessionVersion + 1, "logout must increment session version");

  const revoked = await authenticate(token);
  assert.strictEqual(revoked.nextCalled, false, "revoked token must not authenticate");
  assert.strictEqual(revoked.res.statusCode, 401, "revoked token must fail closed");

  const wrongType = jwt.sign(
    { sub: admin.id, type: "member", sv: admin.sessionVersion },
    env.adminJwt.secret,
    {
      expiresIn: env.adminJwt.expiresIn,
      issuer: env.adminJwt.issuer,
      audience: env.adminJwt.audience,
      algorithm: env.adminJwt.algorithm,
    }
  );
  const rejectedType = await authenticate(wrongType);
  assert.strictEqual(rejectedType.nextCalled, false, "non-admin claims must fail closed");

  const appSource = fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8");
  for (const route of [
    '"/admin/auth/login"',
    '"/admin/auth/mfa/verify"',
    '"/api/admin/auth/login"',
    '"/api/admin/auth/mfa/verify"',
  ]) {
    assert(appSource.includes(route), `${route} must retain the shared authentication rate limit`);
  }
  assert(appSource.includes("authRateLimit"), "Admin authentication routes must retain authentication rate limiting");

  console.log("Admin login fail-closed test: PASS");
}

main().catch((error) => {
  console.error("Admin login fail-closed test: FAIL");
  console.error(error.stack || error.message);
  process.exitCode = 1;
});
