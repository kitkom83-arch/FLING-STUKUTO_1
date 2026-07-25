const jwt = require("jsonwebtoken");
const { z } = require("zod");
const prisma = require("../config/prisma");
const env = require("../config/env");
const { success, fail } = require("../utils/response");
const { verifyPassword } = require("../utils/password");
const {
  LOCAL_DEMO_ADMIN_USERNAME,
  LOCAL_DEMO_ADMIN_PASSWORD,
  localAdminLoginAllowed,
  localAdminDemoPasswordMatches,
  localAdminDemoUsernameMatches,
  buildLocalDemoAdmin,
  buildLocalDemoSite,
} = require("../utils/adminLocalAuth");
const memberService = require("../services/member.service");
const walletService = require("../services/wallet.service");
const pointService = require("../services/point.service");
const oroplayLiveGame = require("../services/oroplayLiveGame.service");
const oroplayAdmin = require("../services/oroplayAdmin.service");
const reportService = require("../services/report.service");
const referralService = require("../services/referral.service");
const rebateService = require("../services/rebate.service");
const commissionService = require("../services/commission.service");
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
const INVALID_ADMIN_LOGIN_MESSAGE = "Invalid admin credentials";

const amountSchema = z.object({
  amount: z.union([z.string(), z.number()]),
  // Reason is now MANDATORY for every credit adjustment so the audit trail always
  // records WHY money moved. Accept either `note` or `reason` (min 1 char).
  note: z.string().trim().min(1, "กรุณากรอกเหตุผล").optional(),
  reason: z.string().trim().min(1, "กรุณากรอกเหตุผล").optional(),
}).refine((data) => Boolean((data.note && data.note.trim()) || (data.reason && data.reason.trim())), {
  message: "กรุณากรอกเหตุผล",
  path: ["note"],
});

const pointSchema = z.object({
  amount: z.union([z.string(), z.number()]),
  reason: z.string().min(1),
  reference_type: z.string().optional(),
  reference_id: z.string().optional(),
});

// A single required-reason schema reused by block / unblock / delete member.
const reasonSchema = z.object({
  reason: z.string().trim().min(1, "กรุณากรอกเหตุผล"),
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

function signAdminToken(admin, options = {}) {
  const payloadType = options.localDemo ? "admin-local" : "admin";
  return jwt.sign(
    {
      sub: admin.id,
      type: payloadType,
      role: admin.role,
      username: admin.username,
      local: !!options.localDemo,
      status: admin.status,
      createdAt: admin.createdAt ? new Date(admin.createdAt).toISOString() : null,
      lastLoginAt: admin.lastLoginAt ? new Date(admin.lastLoginAt).toISOString() : null,
    },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn }
  );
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

function attachLocalDemoLoginSite(req) {
  const requestedSiteCode = String(req.headers["x-site-code"] || req.headers["x-site-domain"] || req.siteCode || "PG77").trim() || "PG77";
  attachSiteToRequest(req, buildLocalDemoSite(requestedSiteCode));
}

async function login(req, res) {
  const data = parseAdminLoginBody(req.body);
  if (!data) return invalidAdminLogin(res);

  const localAdminDemoLogin = localAdminLoginAllowed() &&
    localAdminDemoUsernameMatches(data.username) &&
    localAdminDemoPasswordMatches(data.password);

  let admin = null;
  try {
    if (localAdminDemoLogin) {
      admin = buildLocalDemoAdmin(data.username);
    } else {
      const candidateUsernames = [data.username];
      if (data.username === LOCAL_DEMO_ADMIN_USERNAME) {
        candidateUsernames.push("admin");
      }
      for (const candidateUsername of candidateUsernames) {
        admin = await prisma.admin.findUnique({ where: { username: candidateUsername } });
        if (admin) break;
      }
    }
  } catch (error) {
    console.error({ event: "admin.login.credential_lookup_failed", error: safeAdminLoginError(error) });
    return invalidAdminLogin(res);
  }

  let passwordMatches = false;
  if (localAdminDemoLogin) {
    passwordMatches = true;
  } else if (admin && typeof admin.passwordHash === "string" && admin.passwordHash) {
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

  if (!admin || !passwordMatches) {
    return invalidAdminLogin(res);
  }
  if (admin.status !== "active") {
    const error = new Error("Admin is not active");
    error.statusCode = 403;
    throw error;
  }
  if (localAdminDemoLogin) {
    attachLocalDemoLoginSite(req);
  } else if (!(await ensureAdminLoginSite(req))) {
    return invalidAdminLogin(res);
  }
  if (!req.siteId) {
    return invalidAdminLogin(res);
  }

  if (localAdminDemoLogin) {
    const now = new Date();
    const updated = { ...admin, lastLoginAt: now };
    return success(res, {
      token: signAdminToken(updated, { localDemo: true }),
      admin: publicAdmin(updated),
      localDemo: true,
    });
  }

  const now = new Date();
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

  const updated = localAdminDemoLogin
    ? { ...admin, lastLoginAt: now }
    : await prisma.admin.update({
        where: { id: admin.id },
        data: { lastLoginAt: new Date() },
      });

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
    token: signAdminToken(updated, { localDemo: localAdminDemoLogin }),
    admin: publicAdmin(updated),
    localDemo: false,
  });
}

async function me(req, res) {
  return success(res, publicAdmin(req.admin));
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
  const { reason } = reasonSchema.parse(req.body);
  return success(res, await memberService.setBlocked({ id: req.params.id, blocked: true, reason, admin: req.admin, req, siteId: req.siteId }));
}

async function unblockMember(req, res) {
  const { reason } = reasonSchema.parse(req.body);
  return success(res, await memberService.setBlocked({ id: req.params.id, blocked: false, reason, admin: req.admin, req, siteId: req.siteId }));
}

async function deleteMember(req, res) {
  const { reason } = reasonSchema.parse(req.body);
  return success(res, await memberService.deleteMember({ id: req.params.id, reason, admin: req.admin, req, siteId: req.siteId }));
}

// Load a member (with the site relation) so OroPlay live-game helpers can build
// the deterministic playerCode. 404 if not found in this site.
async function loadMemberForGame(req) {
  const member = await prisma.user.findFirst({
    where: { id: req.params.id, siteId: req.siteId },
    include: { site: true },
  });
  if (!member) {
    const error = new Error("Member not found");
    error.statusCode = 404;
    throw error;
  }
  return member;
}

// GET /admin/members/:id/game-balance — READ-ONLY: how much credit is parked in
// OroPlay for this member right now (helps trace "credit stuck in game").
async function checkMemberGameBalance(req, res) {
  const member = await loadMemberForGame(req);
  const siteCode = (member.site && member.site.code) || req.siteCode || "PG77";
  const result = await oroplayLiveGame.checkLiveBalance({ user: member, siteCode });
  return success(res, result);
}

// POST /admin/members/:id/game-reclaim — pull ALL credit back from OroPlay into
// the member's wallet (settleLiveGame). Money-critical: only credits what
// actually left OroPlay. Records the reason in the audit log.
async function reclaimMemberGameCredit(req, res) {
  const { reason } = reasonSchema.parse(req.body);
  const member = await loadMemberForGame(req);
  const siteCode = (member.site && member.site.code) || req.siteCode || "PG77";
  if (!oroplayLiveGame.liveLaunchEnabled()) {
    return success(res, { returned: "0.00", live: false, message: "OroPlay live mode is disabled" });
  }
  const result = await oroplayLiveGame.settleLiveGame({ user: member, siteId: req.siteId, siteCode });
  await logAdminAction({
    admin: req.admin,
    action: "member.game_reclaim",
    targetType: "user",
    targetId: member.id,
    metadata: { reason, returned: result && result.returned },
    req,
    siteId: req.siteId,
  }).catch(() => {});
  return success(res, { ...result, live: true });
}

// ---- OroPlay admin dashboard (second control panel over the live agent) ----
async function oroplayDashboard(req, res) {
  const balance = await oroplayAdmin.agentBalance();
  return success(res, { agent: balance });
}
async function oroplayVendors(req, res) {
  return success(res, await oroplayAdmin.vendors());
}
async function oroplayGames(req, res) {
  return success(res, await oroplayAdmin.games(req.query.vendor || req.query.vendorCode));
}
// Player balance/history keyed by a MEMBER id (we resolve the OroPlay playerCode
// from the member the same way the launch flow does), so the operator can look a
// member up directly.
async function oroplayPlayerBalance(req, res) {
  const member = await loadMemberForGame(req);
  const siteCode = (member.site && member.site.code) || req.siteCode || "PG77";
  const userCode = oroplayLiveGame.playerCodeFor(member, siteCode);
  return success(res, await oroplayAdmin.playerBalance(userCode));
}
async function oroplayPlayerHistory(req, res) {
  const member = await loadMemberForGame(req);
  const siteCode = (member.site && member.site.code) || req.siteCode || "PG77";
  const userCode = oroplayLiveGame.playerCodeFor(member, siteCode);
  return success(res, await oroplayAdmin.bettingHistory({
    userCode,
    startDate: req.query.startDate,
    endDate: req.query.endDate,
    page: req.query.page,
    limit: req.query.limit,
  }));
}
// System-wide house game profit (from our wallet ledger) + per-day breakdown.
async function oroplayStats(req, res) {
  const days = Number(req.query.days) || 7;
  const start = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const [totals, byDay, byVendor] = await Promise.all([
    oroplayAdmin.systemStats({ siteId: req.siteId }),
    oroplayAdmin.statsByDay({ siteId: req.siteId, days }),
    oroplayAdmin.statsByVendor({ siteId: req.siteId, startDate: start }),
  ]);
  return success(res, { totals, byDay, byVendor, days });
}
// Read-only OroPlay agent config (masked credentials).
async function oroplayAgentConfig(req, res) {
  return success(res, oroplayAdmin.agentConfig());
}
// Vendor on/off settings.
async function oroplayGetSettings(req, res) {
  return success(res, await oroplayAdmin.getVendorSettings(req.siteId));
}
async function oroplaySetSettings(req, res) {
  const schema = z.object({ disabledVendors: z.array(z.string()).default([]) });
  const { disabledVendors } = schema.parse(req.body);
  const result = await oroplayAdmin.setVendorSettings(req.siteId, disabledVendors);
  await logAdminAction({
    admin: req.admin,
    action: "oroplay.vendor_settings",
    targetType: "site",
    targetId: req.siteId,
    metadata: { disabledVendors },
    req,
    siteId: req.siteId,
  }).catch(() => {});
  return success(res, result);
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
      note: data.note || data.reason || "Admin add credit",
    });
    await logAdminAction({
      tx,
      admin: req.admin,
      action: "credit.add",
      targetType: "user",
      targetId: req.params.id,
      before,
      after: movement,
      metadata: { reason: data.note || data.reason },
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
      note: data.note || data.reason || "Admin remove credit",
    });
    await logAdminAction({
      tx,
      admin: req.admin,
      action: "credit.remove",
      targetType: "user",
      targetId: req.params.id,
      before,
      after: movement,
      metadata: { reason: data.note || data.reason },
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

async function listReferrals(req, res) {
  return success(res, await referralService.listAdminReferrals({ siteId: req.siteId, query: req.query }));
}

async function listRebateClaims(req, res) {
  return success(res, await rebateService.listAdminClaims({ siteId: req.siteId, query: req.query }));
}

async function listCommissionClaims(req, res) {
  return success(res, await commissionService.listAdminClaims({ siteId: req.siteId, query: req.query }));
}

async function listPromotionConfigs(req, res) {
  return success(res, await promotionService.listAdminPromotionConfigs(req.siteId));
}

async function logs(req, res) {
  return success(res, await listAdminLogs({ ...req.query, siteId: req.siteId }));
}

// System/security audit trail (auto-deposit credits, rate-limit blocks, etc.)
async function systemLogs(req, res) {
  const { listSystemAuditLogs } = require("../services/systemAudit.service");
  return success(res, await listSystemAuditLogs(req.query, req.siteId));
}

module.exports = {
  login,
  me,
  listMembers,
  getMember,
  getMemberHistory,
  blockMember,
  unblockMember,
  deleteMember,
  checkMemberGameBalance,
  reclaimMemberGameCredit,
  oroplayDashboard,
  oroplayVendors,
  oroplayGames,
  oroplayPlayerBalance,
  oroplayPlayerHistory,
  oroplayStats,
  oroplayAgentConfig,
  oroplayGetSettings,
  oroplaySetSettings,
  addCredit,
  removeCredit,
  addPoints,
  removePoints,
  reportSummary,
  reportDeposits,
  reportWithdrawals,
  reportWalletLedger,
  listReferrals,
  listRebateClaims,
  listCommissionClaims,
  listPromotionConfigs,
  logs,
  systemLogs,
};
