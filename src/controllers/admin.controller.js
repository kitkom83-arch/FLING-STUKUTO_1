const jwt = require("jsonwebtoken");
const { z } = require("zod");
const prisma = require("../config/prisma");
const env = require("../config/env");
const { success, fail } = require("../utils/response");
const { verifyPassword } = require("../utils/password");
const memberService = require("../services/member.service");
const { executeGovernedWrite } = require("../services/adminGovernance.service");
const walletService = require("../services/wallet.service");
const pointService = require("../services/point.service");
const reportService = require("../services/report.service");
const promotionService = require("../services/promotion.service");
const { logAdminAction, listAdminLogs } = require("../services/adminLog.service");
const {
  auditLoginBlockedOutsideSchedule,
  checkAdminLoginSchedule,
} = require("../services/adminWorkSchedule.service");
const { attachSiteToRequest, resolveSiteForRequest } = require("../middleware/siteResolver");

const loginSchema = z.object({
  username: z.string().trim().min(1).optional(),
  email: z.string().trim().min(1).optional(),
  password: z.string().min(1),
}).refine((value) => value.username || value.email);
const verifyMfaSchema = z.object({
  challengeToken: z.string().trim().min(1).max(4096),
  code: z.string().trim().min(6).max(128),
});
const INVALID_ADMIN_LOGIN_MESSAGE = "Invalid admin credentials";
const INVALID_ADMIN_MFA_MESSAGE = "Invalid or expired MFA challenge";
const ADMIN_MFA_CHALLENGE_TTL = "5m";

const amountSchema = z.object({
  amount: z.union([z.string(), z.number()]),
  note: z.string().optional(),
});

const pointSchema = z.object({
  amount: z.union([z.string(), z.number()]),
  reason: z.string().min(1),
  reference_type: z.string().optional(),
  reference_id: z.string().optional(),
});

function publicAdmin(admin) {
  return {
    id: admin.id,
    username: admin.username,
    role: admin.role,
    status: admin.status,
    lastLoginAt: admin.lastLoginAt,
    createdAt: admin.createdAt,
  };
}

function signAdminToken(admin, trustedClaims = {}) {
  return jwt.sign(
    {
      sub: admin.id,
      type: "admin",
      role: admin.role,
      username: admin.username,
      sv: admin.sessionVersion,
      status: admin.status,
      createdAt: admin.createdAt ? new Date(admin.createdAt).toISOString() : null,
      lastLoginAt: admin.lastLoginAt ? new Date(admin.lastLoginAt).toISOString() : null,
      ...trustedClaims,
    },
    env.adminJwt.secret,
    {
      expiresIn: env.adminJwt.expiresIn,
      issuer: env.adminJwt.issuer,
      audience: env.adminJwt.audience,
      algorithm: env.adminJwt.algorithm,
    }
  );
}

function signAdminMfaChallenge(admin, siteId) {
  return jwt.sign(
    {
      sub: admin.id,
      type: "admin_mfa_challenge",
      siteId,
      sv: admin.sessionVersion,
      cv: admin.mfaChallengeVersion,
      amr: ["pwd"],
    },
    env.adminJwt.secret,
    {
      expiresIn: ADMIN_MFA_CHALLENGE_TTL,
      issuer: env.adminJwt.issuer,
      audience: env.adminJwt.audience,
      algorithm: env.adminJwt.algorithm,
    }
  );
}

function invalidAdminMfaError() {
  const error = new Error(INVALID_ADMIN_MFA_MESSAGE);
  error.statusCode = 401;
  return error;
}

function verifyAdminMfaChallenge(token) {
  try {
    const claims = jwt.verify(token, env.adminJwt.secret, {
      algorithms: [env.adminJwt.algorithm],
      issuer: env.adminJwt.issuer,
      audience: env.adminJwt.audience,
    });
    if (
      !claims ||
      claims.type !== "admin_mfa_challenge" ||
      !claims.sub ||
      !claims.siteId ||
      !Number.isInteger(Number(claims.sv)) ||
      !Number.isInteger(Number(claims.cv))
    ) {
      throw invalidAdminMfaError();
    }
    return claims;
  } catch (_error) {
    throw invalidAdminMfaError();
  }
}

function safeAdminLoginError(error) {
  return {
    name: error && error.name ? error.name : "Error",
    code: error && error.code ? error.code : undefined,
    message: "Admin login credential check failed",
  };
}

function invalidAdminLogin(res) {
  return fail(res, INVALID_ADMIN_LOGIN_MESSAGE, 400);
}

function parseAdminLoginBody(body) {
  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) return null;
  return {
    username: parsed.data.username || parsed.data.email,
    password: parsed.data.password,
  };
}

async function ensureAdminLoginSite(req) {
  if (req.siteId) return true;

  try {
    const site = await resolveSiteForRequest(req);
    if (!site) return false;
    attachSiteToRequest(req, site);
    return true;
  } catch (error) {
    console.error({ event: "admin.login.site_resolution_failed", error: safeAdminLoginError(error) });
    return false;
  }
}

async function recordFailedAdminLogin(admin, now) {
  await prisma.$transaction(async (tx) => {
    const updated = await tx.admin.update({
      where: { id: admin.id },
      data: {
        failedLoginAttempts: { increment: 1 },
        lastFailedLoginAt: now,
      },
    });
    if (updated.failedLoginAttempts >= env.auth.maxFailedAttempts) {
      await tx.admin.update({
        where: { id: admin.id },
        data: {
          lockedUntil: new Date(now.getTime() + env.auth.lockoutMinutes * 60_000),
        },
      });
    }
  });
}

async function login(req, res) {
  const data = parseAdminLoginBody(req.body);
  if (!data) return invalidAdminLogin(res);

  let admin = null;
  try {
    admin = await prisma.admin.findUnique({ where: { username: data.username } });
  } catch (error) {
    console.error({ event: "admin.login.credential_lookup_failed", error: safeAdminLoginError(error) });
    return invalidAdminLogin(res);
  }

  const now = new Date();
  if (!admin || admin.status !== "active" || (admin.lockedUntil && admin.lockedUntil > now)) {
    return invalidAdminLogin(res);
  }

  let passwordMatches = false;
  if (typeof admin.passwordHash === "string" && admin.passwordHash) {
    try {
      passwordMatches = await verifyPassword(data.password, admin.passwordHash);
    } catch (_error) {
      console.error({
        event: "admin.login.password_verify_failed",
        error: safeAdminLoginError(_error),
      });
      passwordMatches = false;
    }
  }

  if (!passwordMatches) {
    try {
      await recordFailedAdminLogin(admin, now);
    } catch (error) {
      console.error({ event: "admin.login.lockout_update_failed", error: safeAdminLoginError(error) });
    }
    return invalidAdminLogin(res);
  }
  if (!(await ensureAdminLoginSite(req))) {
    return invalidAdminLogin(res);
  }
  if (!req.siteId) {
    return invalidAdminLogin(res);
  }

  const scheduleCheck = await checkAdminLoginSchedule(admin, now, { siteId: req.siteId });
  if (!scheduleCheck.allowed) {
    await auditLoginBlockedOutsideSchedule({
      admin,
      siteId: req.siteId,
      schedule: scheduleCheck.schedule,
      req,
      now,
    });
    const error = new Error("Admin login is outside allowed work schedule");
    error.statusCode = 403;
    throw error;
  }

  const loginUpdate = await prisma.admin.updateMany({
    where: {
      id: admin.id,
      status: "active",
      OR: [{ lockedUntil: null }, { lockedUntil: { lte: now } }],
    },
    data: {
      lastLoginAt: now,
      failedLoginAttempts: 0,
      lockedUntil: null,
      lastFailedLoginAt: null,
    },
  });
  if (loginUpdate.count !== 1) return invalidAdminLogin(res);
  const updated = {
    ...admin,
    lastLoginAt: now,
    failedLoginAttempts: 0,
    lockedUntil: null,
    lastFailedLoginAt: null,
  };

  await logAdminAction({
    admin: updated,
    action: "admin.login.success",
    targetType: "admin",
    targetId: updated.id,
    before: null,
    after: {
      adminId: updated.id,
      role: updated.role,
      status: updated.status,
      result: "success",
      scheduleResult: scheduleCheck.reason,
    },
    req,
    siteId: req.siteId,
  });

  return success(res, {
    token: signAdminToken(updated, { amr: ["pwd"] }),
    mfaRequired: true,
    mfaConfigured: Boolean(updated.mfaCodeHash),
    mfaChallengeToken: updated.mfaCodeHash
      ? signAdminMfaChallenge(updated, req.siteId)
      : null,
    admin: publicAdmin(updated),
    localDemo: false,
  });
}

async function verifyMfa(req, res) {
  const data = verifyMfaSchema.parse(req.body);
  const claims = verifyAdminMfaChallenge(data.challengeToken);
  if (!(await ensureAdminLoginSite(req)) || !req.siteId || claims.siteId !== req.siteId) {
    throw invalidAdminMfaError();
  }

  const admin = await prisma.admin.findUnique({ where: { id: claims.sub } });
  if (
    !admin ||
    admin.status !== "active" ||
    !admin.mfaCodeHash ||
    Number(admin.sessionVersion) !== Number(claims.sv) ||
    Number(admin.mfaChallengeVersion) !== Number(claims.cv)
  ) {
    throw invalidAdminMfaError();
  }

  let codeMatches = false;
  try {
    codeMatches = await verifyPassword(data.code, admin.mfaCodeHash);
  } catch (_error) {
    codeMatches = false;
  }
  if (!codeMatches) {
    const error = new Error("Invalid MFA code");
    error.statusCode = 401;
    throw error;
  }

  const consumed = await prisma.admin.updateMany({
    where: {
      id: admin.id,
      status: "active",
      sessionVersion: Number(claims.sv),
      mfaChallengeVersion: Number(claims.cv),
    },
    data: { mfaChallengeVersion: { increment: 1 } },
  });
  if (!consumed || consumed.count !== 1) {
    throw invalidAdminMfaError();
  }

  const authTime = Math.floor(Date.now() / 1000);
  const token = signAdminToken(admin, {
    amr: ["pwd", "mfa"],
    auth_time: authTime,
    mfaAt: authTime,
  });
  await logAdminAction({
    admin,
    action: "admin.auth.mfa.verify",
    targetType: "admin",
    targetId: admin.id,
    before: null,
    after: {
      adminId: admin.id,
      role: admin.role,
      result: "success",
      authenticationMethods: ["pwd", "mfa"],
    },
    req,
    siteId: req.siteId,
  });

  return success(res, {
    token,
    mfaVerified: true,
    admin: publicAdmin(admin),
    localDemo: false,
  });
}

async function me(req, res) {
  return success(res, publicAdmin(req.admin));
}

async function logout(req, res) {
  await prisma.admin.update({
    where: { id: req.admin.id },
    data: { sessionVersion: { increment: 1 } },
  });
  return success(res, { revoked: true });
}

async function listMembers(req, res) {
  return success(res, await memberService.listMembers(req.query, req.siteId));
}

async function getMember(req, res) {
  return success(res, await memberService.getMember(req.params.id, req.siteId));
}

async function getMemberHistory(req, res) {
  return success(res, await memberService.getMemberHistory(req.params.id, req.query, req.siteId));
}

async function blockMember(req, res) {
  const governed = await executeGovernedWrite({
    req,
    operation: "admin.member.block",
    targetId: req.params.id,
  });
  return success(res, governed, governed.status === "pending_approval" ? 202 : 200);
}

async function unblockMember(req, res) {
  const governed = await executeGovernedWrite({
    req,
    operation: "admin.member.unblock",
    targetId: req.params.id,
  });
  return success(res, governed, governed.status === "pending_approval" ? 202 : 200);
}

async function addCredit(req, res) {
  const data = amountSchema.parse(req.body);
  const result = await prisma.$transaction(async (tx) => {
    const before = await tx.user.findFirst({ where: { id: req.params.id, siteId: req.siteId } });
    if (!before) {
      const error = new Error("Member not found");
      error.statusCode = 404;
      throw error;
    }
    const movement = await walletService.createWalletMovement({
      tx,
      userId: req.params.id,
      siteId: req.siteId,
      type: "admin_add_credit",
      amount: data.amount,
      referenceType: "admin_credit",
      referenceId: req.admin.id,
      createdByType: "admin",
      createdById: req.admin.id,
      note: data.note || "Admin add credit",
    });
    await logAdminAction({
      tx,
      admin: req.admin,
      action: "credit.add",
      targetType: "user",
      targetId: req.params.id,
      before,
      after: movement,
      req,
      siteId: req.siteId,
    });
    return movement;
  });
  return success(res, result);
}

async function removeCredit(req, res) {
  const data = amountSchema.parse(req.body);
  const result = await prisma.$transaction(async (tx) => {
    const before = await tx.user.findFirst({ where: { id: req.params.id, siteId: req.siteId } });
    if (!before) {
      const error = new Error("Member not found");
      error.statusCode = 404;
      throw error;
    }
    const movement = await walletService.createWalletMovement({
      tx,
      userId: req.params.id,
      siteId: req.siteId,
      type: "admin_remove_credit",
      amount: data.amount,
      referenceType: "admin_credit",
      referenceId: req.admin.id,
      createdByType: "admin",
      createdById: req.admin.id,
      note: data.note || "Admin remove credit",
    });
    await logAdminAction({
      tx,
      admin: req.admin,
      action: "credit.remove",
      targetType: "user",
      targetId: req.params.id,
      before,
      after: movement,
      req,
      siteId: req.siteId,
    });
    return movement;
  });
  return success(res, result);
}

async function addPoints(req, res) {
  const data = pointSchema.parse(req.body);
  return success(
    res,
    await pointService.movePoints({
      userId: req.params.id,
      siteId: req.siteId,
      amount: data.amount,
      direction: "add",
      reason: data.reason,
      referenceType: data.reference_type,
      referenceId: data.reference_id,
      admin: req.admin,
      req,
    })
  );
}

async function removePoints(req, res) {
  const data = pointSchema.parse(req.body);
  return success(
    res,
    await pointService.movePoints({
      userId: req.params.id,
      siteId: req.siteId,
      amount: data.amount,
      direction: "remove",
      reason: data.reason,
      referenceType: data.reference_type,
      referenceId: data.reference_id,
      admin: req.admin,
      req,
    })
  );
}

async function reportSummary(req, res) {
  return success(res, await reportService.summary(req.siteId));
}

async function reportDeposits(req, res) {
  return success(res, await reportService.deposits(req.query, req.siteId));
}

async function reportWithdrawals(req, res) {
  return success(res, await reportService.withdrawals(req.query, req.siteId));
}

async function reportWalletLedger(req, res) {
  return success(res, await reportService.walletLedger(req.query, req.siteId));
}

async function listPromotionConfigs(req, res) {
  return success(res, await promotionService.listAdminPromotionConfigs(req.siteId));
}

async function logs(req, res) {
  return success(res, await listAdminLogs({ ...req.query, siteId: req.siteId }));
}

module.exports = {
  login,
  verifyMfa,
  logout,
  me,
  listMembers,
  getMember,
  getMemberHistory,
  blockMember,
  unblockMember,
  addCredit,
  removeCredit,
  addPoints,
  removePoints,
  reportSummary,
  reportDeposits,
  reportWithdrawals,
  reportWalletLedger,
  listPromotionConfigs,
  logs,
};
