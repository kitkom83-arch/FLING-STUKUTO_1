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
const adminTwoFactorService = require("../services/adminTwoFactor.service");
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

// Short-lived token that proves step-1 (password) passed and 2FA is still owed.
// It is NOT an admin session token — it only unlocks POST /admin/auth/2fa/verify.
function signTwoFactorChallenge(admin, siteId) {
  return jwt.sign(
    { sub: admin.id, type: "admin-2fa-challenge", siteId, username: admin.username },
    env.jwtSecret,
    { expiresIn: "5m" }
  );
}

function verifyTwoFactorChallenge(challengeToken) {
  try {
    const payload = jwt.verify(String(challengeToken || ""), env.jwtSecret);
    if (!payload || payload.type !== "admin-2fa-challenge") return null;
    return payload;
  } catch (_e) {
    return null;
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

  // --- Two-factor gate (step 1 passed). If this real admin has 2FA enabled,
  // do NOT issue a session token yet: return a short-lived challenge so the
  // client must complete step 2 via POST /admin/auth/2fa/verify.
  if (!localAdminDemoLogin && admin.twoFactorEnabled) {
    // For Telegram 2FA, push a fresh login code to the admin's bound chat now.
    let telegramSent = null;
    if (admin.twoFactorMethod === "telegram") {
      const sent = await adminTwoFactorService.sendTelegramLoginCode(admin, req.siteId);
      telegramSent = Boolean(sent && sent.ok);
    }
    await logAdminAction({
      admin,
      action: "admin.login.2fa_required",
      targetType: "admin",
      targetId: admin.id,
      before: null,
      after: { adminId: admin.id, method: admin.twoFactorMethod, result: "password_ok_2fa_required", telegramSent },
      req,
      siteId: req.siteId,
    });
    return success(res, {
      require2fa: true,
      method: admin.twoFactorMethod || "totp",
      telegramSent,
      challengeToken: signTwoFactorChallenge(admin, req.siteId),
    });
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

// ===========================================================================
// TWO-FACTOR AUTHENTICATION (2FA / TOTP)
// ===========================================================================

const twoFactorVerifySchema = z.object({
  challengeToken: z.string().trim().min(1),
  code: z.string().trim().min(1),
});
const twoFactorCodeSchema = z.object({
  code: z.string().trim().min(1),
});

// Login step 2: exchange a valid challengeToken + 2FA code for a real session.
async function verifyTwoFactor(req, res) {
  const parsed = twoFactorVerifySchema.safeParse(req.body);
  if (!parsed.success) return fail(res, "\u0e02\u0e49\u0e2d\u0e21\u0e39\u0e25\u0e44\u0e21\u0e48\u0e04\u0e23\u0e1a", 400);
  const payload = verifyTwoFactorChallenge(parsed.data.challengeToken);
  if (!payload) return fail(res, "\u0e40\u0e0b\u0e2a\u0e0a\u0e31\u0e19\u0e22\u0e37\u0e19\u0e22\u0e31\u0e19\u0e2b\u0e21\u0e14\u0e2d\u0e32\u0e22\u0e38 \u0e01\u0e23\u0e38\u0e13\u0e32\u0e40\u0e02\u0e49\u0e32\u0e2a\u0e39\u0e48\u0e23\u0e30\u0e1a\u0e1a\u0e43\u0e2b\u0e21\u0e48", 401);

  const admin = await prisma.admin.findUnique({ where: { id: payload.sub } });
  if (!admin || admin.status !== "active") return fail(res, "\u0e44\u0e21\u0e48\u0e1e\u0e1a\u0e1a\u0e31\u0e0d\u0e0a\u0e35\u0e41\u0e2d\u0e14\u0e21\u0e34\u0e19", 401);

  // Verify against whichever 2FA method the admin enabled.
  const result = admin.twoFactorMethod === "telegram"
    ? await adminTwoFactorService.verifyLoginTelegram(admin, parsed.data.code)
    : await adminTwoFactorService.verifyLoginTotp(admin, parsed.data.code);
  if (!result.ok) {
    return fail(res, "\u0e23\u0e2b\u0e31\u0e2a\u0e22\u0e37\u0e19\u0e22\u0e31\u0e19\u0e44\u0e21\u0e48\u0e16\u0e39\u0e01\u0e15\u0e49\u0e2d\u0e07", 400);
  }

  // Re-attach the site captured at step 1 (challenge carries siteId).
  if (payload.siteId) req.siteId = payload.siteId;

  const updated = await prisma.admin.update({
    where: { id: admin.id },
    data: { lastLoginAt: new Date() },
  });

  await logAdminAction({
    admin: updated,
    action: "admin.login.2fa_success",
    targetType: "admin",
    targetId: updated.id,
    before: null,
    after: { adminId: updated.id, method: result.method, result: "success" },
    req,
    siteId: req.siteId,
  });

  return success(res, {
    token: signAdminToken(updated),
    admin: publicAdmin(updated),
    twoFactor: result.method,
  });
}

// Settings: 2FA status for the logged-in admin.
async function getTwoFactorStatus(req, res) {
  return success(res, await adminTwoFactorService.getStatus(req.admin));
}

// Settings: begin TOTP enrolment (returns QR to scan).
async function setupTwoFactor(req, res) {
  const data = await adminTwoFactorService.setupTotp(req.admin);
  await logAdminAction({
    admin: req.admin,
    action: "admin.2fa.setup_started",
    targetType: "admin",
    targetId: req.admin.id,
    before: null,
    after: { method: "totp" },
    req,
    siteId: req.siteId,
  });
  return success(res, data);
}

// Settings: confirm the first TOTP code -> enable 2FA + return backup codes.
async function confirmTwoFactor(req, res) {
  const parsed = twoFactorCodeSchema.safeParse(req.body);
  if (!parsed.success) return fail(res, "\u0e01\u0e23\u0e38\u0e13\u0e32\u0e01\u0e23\u0e2d\u0e01\u0e23\u0e2b\u0e31\u0e2a 6 \u0e2b\u0e25\u0e31\u0e01", 400);
  const data = await adminTwoFactorService.confirmTotp(req.admin, parsed.data.code);
  await logAdminAction({
    admin: req.admin,
    action: "admin.2fa.enabled",
    targetType: "admin",
    targetId: req.admin.id,
    before: null,
    after: { method: "totp" },
    req,
    siteId: req.siteId,
  });
  return success(res, data);
}

// Settings: turn 2FA off.
async function disableTwoFactor(req, res) {
  const data = await adminTwoFactorService.disableTotp(req.admin);
  await logAdminAction({
    admin: req.admin,
    action: "admin.2fa.disabled",
    targetType: "admin",
    targetId: req.admin.id,
    before: null,
    after: { result: "disabled" },
    req,
    siteId: req.siteId,
  });
  return success(res, data);
}

// Settings: begin Telegram 2FA binding (returns a deep-link to press START).
async function setupTelegramTwoFactor(req, res) {
  const data = await adminTwoFactorService.setupTelegram(req.admin, req.siteId);
  await logAdminAction({
    admin: req.admin,
    action: "admin.2fa.telegram_bind_started",
    targetType: "admin",
    targetId: req.admin.id,
    before: null,
    after: { method: "telegram" },
    req,
    siteId: req.siteId,
  });
  return success(res, data);
}

// Settings: poll whether Telegram is now bound (admin pressed START).
async function telegramTwoFactorStatus(req, res) {
  return success(res, await adminTwoFactorService.getTelegramBindStatus(req.admin));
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

// POST /admin/members/:id/impersonate — "เข้าสู่ระบบแทนสมาชิก" (login as member).
// Issues a member JWT the admin can use to open the member frontend and see
// exactly what the customer sees (troubleshooting). SAFETY: does NOT rotate the
// member's tokenVersion, so the customer's own active session is NOT kicked out.
// The token carries imp:true + the acting admin id so it can be audited/flagged.
// Every use is written to the admin audit log with a reason.
async function impersonateMember(req, res) {
  const { reason } = reasonSchema.parse(req.body);
  const member = await prisma.user.findFirst({
    where: { id: req.params.id, siteId: req.siteId },
    include: { site: true },
  });
  if (!member) {
    const error = new Error("Member not found");
    error.statusCode = 404;
    throw error;
  }
  if (member.status === "deleted") {
    const error = new Error("สมาชิกถูกลบแล้ว");
    error.statusCode = 400;
    throw error;
  }
  // Sign a member token WITHOUT bumping tokenVersion (keep the customer's session
  // alive). Add imp/impBy claims + a short 30-min expiry for the impersonation.
  const token = jwt.sign(
    {
      sub: member.id,
      type: "member",
      phone: member.phone,
      siteId: member.siteId,
      siteCode: member.site && member.site.code,
      tv: Number(member.tokenVersion || 0),
      imp: true,
      impBy: req.admin && req.admin.id,
    },
    env.jwtSecret,
    { expiresIn: "30m" }
  );
  await logAdminAction({
    admin: req.admin,
    action: "member.impersonate",
    targetType: "user",
    targetId: member.id,
    metadata: { reason, username: member.username, phone: member.phone },
    req,
  });
  return success(res, {
    token,
    member: { id: member.id, username: member.username, phone: member.phone },
    siteCode: (member.site && member.site.code) || req.siteCode || "PG77",
    expiresInMinutes: 30,
  });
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
  const result = await oroplayLiveGame.checkLiveBalance({ user: member, siteId: member.siteId || req.siteId, siteCode });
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
  const schema = z.object({
    disabledVendors: z.array(z.string()).default([]),
    vendorBadges: z.record(z.string(), z.string()).optional(),
    vendorCovers: z.record(z.string(), z.string()).optional(),
    vendorLogos: z.record(z.string(), z.string()).optional(),
  });
  const { disabledVendors, vendorBadges, vendorCovers, vendorLogos } = schema.parse(req.body);
  const result = await oroplayAdmin.setVendorSettings(req.siteId, disabledVendors, vendorBadges, vendorCovers, vendorLogos);
  await logAdminAction({
    admin: req.admin,
    action: "oroplay.vendor_settings",
    targetType: "site",
    targetId: req.siteId,
    metadata: { disabledVendors, vendorBadges: vendorBadges || {}, vendorCovers: vendorCovers || {}, vendorLogos: vendorLogos || {} },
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

async function reportReconciliation(req, res) {
  return success(res, await reportService.reconciliation(req.query, req.siteId));
}

async function reportOverview(req, res) {
  return success(res, await reportService.overview(req.query, req.siteId));
}

async function reportRetention(req, res) {
  return success(res, await reportService.retention(req.query, req.siteId));
}

async function reportTopPlayers(req, res) {
  return success(res, await reportService.topPlayers(req.query, req.siteId));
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
  verifyTwoFactor,
  getTwoFactorStatus,
  setupTwoFactor,
  confirmTwoFactor,
  disableTwoFactor,
  setupTelegramTwoFactor,
  telegramTwoFactorStatus,
  listMembers,
  getMember,
  getMemberHistory,
  blockMember,
  unblockMember,
  deleteMember,
  impersonateMember,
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
  reportReconciliation,
  reportOverview,
  reportRetention,
  reportTopPlayers,
  listReferrals,
  listRebateClaims,
  listCommissionClaims,
  listPromotionConfigs,
  logs,
  systemLogs,
};
