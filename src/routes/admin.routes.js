const express = require("express");
const env = require("../config/env");
const adminAuth = require("../middleware/adminAuth");
const { siteAccess } = require("../middleware/siteAccess");

// Gate the whole ซีเนีย (senior) control layer at the API. When SENIOR_ENABLED
// is off (a child betting-only site), every /senior/* route 403s so the layer
// cannot be reached even by hitting the API directly.
function requireSenior(req, res, next) {
  if (env.senior && env.senior.enabled) return next();
  return res.status(403).json({ success: false, code: "SENIOR_DISABLED", message: "ระบบซีเนียถูกปิดใช้งานบนไซต์นี้" });
}
const { requirePermission } = require("../middleware/adminPermission");
const { requireStepUp } = require("../middleware/requireStepUp");
const adminController = require("../controllers/admin.controller");
const adminAuditController = require("../controllers/adminAudit.controller");
const adminPermissionController = require("../controllers/adminPermission.controller");
const adminSiteController = require("../controllers/adminSite.controller");
const gameCatalogController = require("../controllers/gameCatalog.controller");
const bankAccountController = require("../controllers/bankAccount.controller");
const bankMockController = require("../controllers/bankMock.controller");
const depositController = require("../controllers/deposit.controller");
const truemoneyController = require("../controllers/truemoneyDeposit.controller");
const omiseDepositController = require("../controllers/omiseDeposit.controller");
const withdrawController = require("../controllers/withdraw.controller");
const promotionAdminDryRunController = require("../controllers/promotionAdminDryRun.controller");
const promotionAdminController = require("../controllers/promotionAdmin.controller");
const activityConfigController = require("../controllers/activityConfig.controller");
const rankingController = require("../controllers/ranking.controller");
const articleAdminController = require("../controllers/articleAdmin.controller");
const tournamentAdminController = require("../controllers/tournamentAdmin.controller");
const bankSmsAdminController = require("../controllers/bankSmsAdmin.controller");
const authPolicyAdminController = require("../controllers/authPolicyAdmin.controller");
const authProviderAdminController = require("../controllers/authProviderAdmin.controller");
const shopController = require("../controllers/shop.controller");
const mysteryBoxController = require("../controllers/mysteryBox.controller");
const checkinAdminController = require("../controllers/checkin.controller");
const freeCreditAdminController = require("../controllers/freeCredit.controller");
const wheelController = require("../controllers/wheel.controller");
const codeCenterController = require("../controllers/codeCenter.controller");
const adminExpenseController = require("../controllers/adminExpense.controller");
const adminUploadController = require("../controllers/adminUpload.controller");
const { adminHasPermission } = require("../services/adminPermission.service");
const { asyncHandler } = require("../middleware/errorHandler");
const { fail } = require("../utils/response");

const router = express.Router();
const protectedSite = [adminAuth, siteAccess];
const can = (permission) => requirePermission(permission);
const canForSite = (permission) => requirePermission(permission, { siteIdParam: "id" });
const canAny = (permissions) => async (req, res, next) => {
  try {
    for (const permission of permissions) {
      if (await adminHasPermission(req.admin, req.siteId, permission)) return next();
    }
    return fail(res, "Admin permission denied", 403, { permissions });
  } catch (error) {
    return next(error);
  }
};
const canWheelRewardUpdate = async (req, res, next) => {
  try {
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const keys = Object.keys(body).filter((key) => key !== "reason");
    const permissions =
      keys.length === 1 && keys[0] === "status"
        ? body.status === "active"
          ? ["wheel.reward.enable", "wheel.rewards.status.update"]
          : ["wheel.reward.disable", "wheel.rewards.status.update"]
        : ["wheel.reward.update", "wheel.rewards.update"];
    for (const permission of permissions) {
      if (await adminHasPermission(req.admin, req.siteId, permission)) return next();
    }
    return fail(res, "Admin permission denied", 403, { permissions });
  } catch (error) {
    return next(error);
  }
};
const canAuditLogs = async (req, res, next) => {
  try {
    if (await adminHasPermission(req.admin, req.siteId, "admin.audit.view")) return next();
    if (await adminHasPermission(req.admin, req.siteId, "wheel.audit.view")) {
      req.auditWheelOnly = true;
      return next();
    }
    return fail(res, "Admin permission denied", 403, { permissions: ["admin.audit.view", "wheel.audit.view"] });
  } catch (error) {
    return next(error);
  }
};

router.get("/me", protectedSite, asyncHandler(adminController.me));

// --- Two-factor authentication (2FA) self-management (any logged-in admin) ---
router.get("/auth/2fa/status", protectedSite, asyncHandler(adminController.getTwoFactorStatus));
router.post("/auth/2fa/setup", protectedSite, asyncHandler(adminController.setupTwoFactor));
router.post("/auth/2fa/confirm", protectedSite, asyncHandler(adminController.confirmTwoFactor));
router.post("/auth/2fa/disable", protectedSite, asyncHandler(adminController.disableTwoFactor));
// Telegram-based 2FA
router.post("/auth/2fa/telegram/setup", protectedSite, asyncHandler(adminController.setupTelegramTwoFactor));
router.get("/auth/2fa/telegram/status", protectedSite, asyncHandler(adminController.telegramTwoFactorStatus));

router.get("/permissions/me", protectedSite, asyncHandler(adminPermissionController.me));
router.get("/permissions", protectedSite, canAny(["admin.roles.view", "admin.manage"]), asyncHandler(adminPermissionController.listPermissions));
router.get(
  "/permissions/catalog",
  protectedSite,
  canAny(["admin.roles.view", "admin.security.view", "admin.manage"]),
  asyncHandler(adminPermissionController.listPermissionCatalog)
);
router.get("/roles", protectedSite, canAny(["admin.roles.view", "admin.manage"]), asyncHandler(adminPermissionController.listRoles));
router.get("/roles/:role", protectedSite, canAny(["admin.roles.view", "admin.manage"]), asyncHandler(adminPermissionController.roleDetail));
router.patch(
  "/roles/:role/permissions",
  protectedSite,
  canAny(["admin.roles.update", "admin.manage"]),
  asyncHandler(adminPermissionController.patchRolePermissions)
);
router.get("/admins/:id/permissions", protectedSite, canAny(["admin.roles.view", "admin.manage"]), asyncHandler(adminPermissionController.getAdmin));
router.patch("/admins/:id/role", protectedSite, canAny(["admin.roles.update", "admin.manage"]), asyncHandler(adminPermissionController.assignAdminRole));
router.get(
  "/work-schedules",
  protectedSite,
  canAny(["admin.workSchedule.view", "admin.schedule.view", "admin.manage"]),
  asyncHandler(adminPermissionController.listWorkSchedules)
);
router.get(
  "/work-schedules/:adminId",
  protectedSite,
  canAny(["admin.workSchedule.view", "admin.schedule.view", "admin.manage"]),
  asyncHandler(adminPermissionController.getWorkSchedule)
);
router.patch(
  "/work-schedules/:adminId",
  protectedSite,
  canAny(["admin.workSchedule.update", "admin.schedule.update", "admin.manage"]),
  asyncHandler(adminPermissionController.patchWorkSchedule)
);
router.post(
  "/work-schedules/:adminId/override",
  protectedSite,
  canAny(["admin.schedule.override", "admin.manage"]),
  asyncHandler(adminPermissionController.postWorkScheduleOverride)
);
router.delete(
  "/work-schedules/:adminId/override",
  protectedSite,
  canAny(["admin.schedule.override", "admin.manage"]),
  asyncHandler(adminPermissionController.deleteWorkScheduleOverride)
);
router.get(
  "/work-schedules/:adminId/audit-logs",
  protectedSite,
  canAny(["admin.workSchedule.view", "admin.schedule.view", "admin.manage"]),
  asyncHandler(adminPermissionController.listWorkScheduleAuditLogs)
);
router.get(
  "/admins/:id/work-schedule",
  protectedSite,
  canAny(["admin.workSchedule.view", "admin.schedule.view", "admin.manage"]),
  asyncHandler(adminPermissionController.getWorkSchedule)
);
router.patch(
  "/admins/:id/work-schedule",
  protectedSite,
  canAny(["admin.workSchedule.update", "admin.schedule.update", "admin.manage"]),
  asyncHandler(adminPermissionController.patchWorkSchedule)
);
router.post(
  "/admins/:id/work-schedule/override",
  protectedSite,
  canAny(["admin.schedule.override", "admin.manage"]),
  asyncHandler(adminPermissionController.postWorkScheduleOverride)
);
router.delete(
  "/admins/:id/work-schedule/override",
  protectedSite,
  canAny(["admin.schedule.override", "admin.manage"]),
  asyncHandler(adminPermissionController.deleteWorkScheduleOverride)
);
router.get("/logs", protectedSite, can("reports.view"), asyncHandler(adminController.logs));
router.get("/system-logs", protectedSite, can("reports.view"), asyncHandler(adminController.systemLogs));
router.get("/audit-logs", protectedSite, canAuditLogs, asyncHandler(adminAuditController.auditLogs));
router.get("/audit-logs/summary", protectedSite, canAuditLogs, asyncHandler(adminAuditController.auditLogsSummary));
router.get("/security-events", protectedSite, can("admin.security.view"), asyncHandler(adminAuditController.securityEvents));
router.get(
  "/security-events/summary",
  protectedSite,
  can("admin.security.view"),
  asyncHandler(adminAuditController.securityEventsSummary)
);

router.get("/wheel/config", protectedSite, canAny(["wheel.view", "wheel.campaign.view"]), asyncHandler(wheelController.adminConfig));
router.patch("/wheel/campaign", protectedSite, can("wheel.campaign.update"), asyncHandler(wheelController.updateCampaign));
router.post("/wheel/rewards", protectedSite, canAny(["wheel.reward.create", "wheel.rewards.create"]), asyncHandler(wheelController.createReward));
router.patch("/wheel/rewards/:id", protectedSite, canWheelRewardUpdate, asyncHandler(wheelController.updateReward));
router.delete("/wheel/rewards/:id", protectedSite, canWheelRewardUpdate, asyncHandler(wheelController.deleteReward));
router.get("/wheel/spins", protectedSite, canAny(["wheel.spin.view", "wheel.spins.view"]), asyncHandler(wheelController.adminSpins));
router.get("/wheel/member-rewards", protectedSite, can("wheel.claims.view"), asyncHandler(wheelController.adminMemberRewards));
router.patch(
  "/wheel/member-rewards/:id/status",
  protectedSite,
  can("wheel.claims.status.update"),
  asyncHandler(wheelController.updateMemberRewardStatus)
);

router.get("/sites", protectedSite, can("settings.website.view"), asyncHandler(adminSiteController.listSites));
router.get("/senior/overview", protectedSite, requireSenior, can("settings.website.view"), asyncHandler(adminSiteController.seniorOverview));
// Senior Control — win/lose + billing + lock/unlock + holders (owner-only control layer)
router.get("/senior/control", protectedSite, requireSenior, can("settings.website.view"), asyncHandler(adminSiteController.seniorControl));
router.post("/senior/sites/:siteId/billing", protectedSite, requireSenior, can("settings.website.update"), asyncHandler(adminSiteController.setSeniorBilling));
router.post("/senior/sites/:siteId/lock", protectedSite, requireSenior, can("settings.website.update"), asyncHandler(adminSiteController.setSeniorLock));
router.get("/senior/sites/:siteId/holders", protectedSite, requireSenior, can("settings.website.view"), asyncHandler(adminSiteController.seniorSiteHolders));
// Central Wallet (ถังกลาง) — senior pays credit out to child sites
router.get("/senior/wallet", protectedSite, requireSenior, can("settings.website.view"), asyncHandler(adminSiteController.seniorWallet));
router.post("/senior/wallet/topup", protectedSite, requireSenior, can("settings.website.update"), asyncHandler(adminSiteController.seniorWalletTopup));
router.post("/senior/wallet/transfer", protectedSite, requireSenior, can("settings.website.update"), asyncHandler(adminSiteController.seniorWalletTransfer));
router.get("/senior/sites/:siteId/credit-pool", protectedSite, requireSenior, can("settings.website.view"), asyncHandler(adminSiteController.seniorSiteCreditPool));
// Bills (ประวัติบิล + mark-paid)
router.post("/senior/sites/:siteId/bill/issue", protectedSite, requireSenior, can("settings.website.update"), asyncHandler(adminSiteController.seniorIssueBill));
router.get("/senior/bills", protectedSite, requireSenior, can("settings.website.view"), asyncHandler(adminSiteController.seniorBills));
router.post("/senior/bills/:billId/mark-paid", protectedSite, requireSenior, can("settings.website.update"), asyncHandler(adminSiteController.seniorBillMarkPaid));
router.post("/senior/bills/auto-lock", protectedSite, requireSenior, can("settings.website.update"), asyncHandler(adminSiteController.seniorAutoLockOverdue));
// OroPlay admin dashboard (second control panel over the live agent)
router.get("/oroplay/dashboard", protectedSite, can("settings.website.view"), asyncHandler(adminController.oroplayDashboard));
router.get("/oroplay/vendors", protectedSite, can("settings.website.view"), asyncHandler(adminController.oroplayVendors));
router.get("/oroplay/games", protectedSite, can("settings.website.view"), asyncHandler(adminController.oroplayGames));
router.get("/oroplay/players/:id/balance", protectedSite, can("members.view"), asyncHandler(adminController.oroplayPlayerBalance));
router.get("/oroplay/players/:id/history", protectedSite, can("members.view"), asyncHandler(adminController.oroplayPlayerHistory));
router.get("/oroplay/stats", protectedSite, can("settings.website.view"), asyncHandler(adminController.oroplayStats));
router.get("/oroplay/agent-config", protectedSite, can("settings.website.view"), asyncHandler(adminController.oroplayAgentConfig));
router.get("/oroplay/settings", protectedSite, can("settings.website.view"), asyncHandler(adminController.oroplayGetSettings));
router.post("/oroplay/settings", protectedSite, can("settings.website.update"), asyncHandler(adminController.oroplaySetSettings));
router.get("/sites/current/config", protectedSite, can("settings.website.view"), asyncHandler(adminSiteController.currentConfig));
router.get("/sites/:id", adminAuth, canForSite("settings.website.view"), asyncHandler(adminSiteController.getSite));
router.post("/sites/:id/settings", adminAuth, canForSite("settings.website.update"), asyncHandler(adminSiteController.updateSettings));
router.post("/sites/:id/theme", adminAuth, canForSite("settings.website.update"), asyncHandler(adminSiteController.updateTheme));
router.get("/sites/:id/bank-accounts", adminAuth, canForSite("bank.view"), asyncHandler(adminSiteController.listBankAccounts));
router.post("/sites/:id/bank-accounts", adminAuth, canForSite("bank.update"), asyncHandler(adminSiteController.createBankAccount));
router.put("/sites/:id/bank-accounts/:bankAccountId", adminAuth, canForSite("bank.update"), asyncHandler(adminSiteController.updateBankAccount));
router.delete("/sites/:id/bank-accounts/:bankAccountId", adminAuth, canForSite("bank.update"), asyncHandler(adminSiteController.disableBankAccount));
router.get("/games", protectedSite, canAny(["settings.website.view", "admin.manage"]), asyncHandler(gameCatalogController.list));
router.get("/games/sync/status", protectedSite, canAny(["settings.website.view", "admin.manage"]), asyncHandler(gameCatalogController.syncStatus));
router.post("/games/sync", protectedSite, canAny(["settings.website.update", "admin.manage"]), asyncHandler(gameCatalogController.sync));
router.put("/games/:id/status", protectedSite, canAny(["settings.website.update", "admin.manage"]), asyncHandler(gameCatalogController.updateStatus));
router.put("/games/:id/thumbnail", protectedSite, canAny(["settings.website.update", "admin.manage"]), asyncHandler(gameCatalogController.updateThumbnail));
router.get("/sites/:id/game-providers", adminAuth, canForSite("settings.website.view"), asyncHandler(adminSiteController.listGameProviders));
router.post("/sites/:id/game-providers", adminAuth, canForSite("settings.website.update"), asyncHandler(adminSiteController.createGameProvider));
router.put("/sites/:id/game-providers/:configId", adminAuth, canForSite("settings.website.update"), asyncHandler(adminSiteController.updateGameProvider));
router.get("/sites/:id/payment-configs", adminAuth, canForSite("settings.website.view"), asyncHandler(adminSiteController.listPaymentConfigs));
router.post("/sites/:id/payment-configs", adminAuth, canForSite("settings.website.update"), asyncHandler(adminSiteController.createPaymentConfig));
router.put("/sites/:id/payment-configs/:configId", adminAuth, canForSite("settings.website.update"), asyncHandler(adminSiteController.updatePaymentConfig));

router.get("/members", protectedSite, can("members.view"), asyncHandler(adminController.listMembers));
router.get("/members/:id/history", protectedSite, can("members.view"), asyncHandler(adminController.getMemberHistory));
router.get("/members/:id", protectedSite, can("members.view"), asyncHandler(adminController.getMember));
router.post("/members/:id/block", protectedSite, can("members.update"), asyncHandler(adminController.blockMember));
router.post("/members/:id/unblock", protectedSite, can("members.update"), asyncHandler(adminController.unblockMember));
router.post("/members/:id/credit/add", protectedSite, can("members.update"), requireStepUp(), asyncHandler(adminController.addCredit));
router.post("/members/:id/credit/remove", protectedSite, can("members.update"), requireStepUp(), asyncHandler(adminController.removeCredit));
router.post("/members/:id/points/add", protectedSite, can("members.update"), asyncHandler(adminController.addPoints));
router.post("/members/:id/points/remove", protectedSite, can("members.update"), asyncHandler(adminController.removePoints));
router.delete("/members/:id", protectedSite, can("members.update"), asyncHandler(adminController.deleteMember));
router.post("/members/:id/impersonate", protectedSite, can("members.update"), asyncHandler(adminController.impersonateMember));
router.get("/members/:id/game-balance", protectedSite, can("members.view"), asyncHandler(adminController.checkMemberGameBalance));
router.post("/members/:id/game-reclaim", protectedSite, can("members.update"), asyncHandler(adminController.reclaimMemberGameCredit));

router.get("/bank-accounts/pending", protectedSite, can("members.bank.view"), asyncHandler(bankAccountController.pending));
router.post("/bank-accounts/:id/approve", protectedSite, can("members.bank.approve"), asyncHandler(bankAccountController.approve));
router.post("/bank-accounts/:id/reject", protectedSite, can("members.bank.approve"), asyncHandler(bankAccountController.reject));
router.get("/bank/mock/statements/deposits", protectedSite, can("bank.view"), asyncHandler(bankMockController.listDepositStatements));
router.get("/bank/mock/statements/withdrawals", protectedSite, can("bank.view"), asyncHandler(bankMockController.listWithdrawStatements));
router.post("/slip-ocr/mock/verify", protectedSite, can("bank.view"), asyncHandler(bankMockController.verifySlip));

router.get("/deposits", protectedSite, can("deposits.view"), asyncHandler(depositController.listAdmin));
router.get("/deposits/stats", protectedSite, can("deposits.view"), asyncHandler(depositController.statsAdmin));
router.post("/deposits/:id/approve", protectedSite, can("deposits.approve"), asyncHandler(depositController.approve));
router.post("/deposits/:id/reject", protectedSite, can("deposits.approve"), asyncHandler(depositController.reject));
router.post("/deposits/:id/reconcile", protectedSite, can("deposits.approve"), asyncHandler(depositController.reconcileAdmin));
// TrueMoney reconciliation: batch reconcile pending deposits; mock-ingest a
// fake incoming transfer (mock mode only) for end-to-end testing.
router.post("/deposits/truemoney/reconcile-all", protectedSite, can("deposits.approve"), asyncHandler(truemoneyController.reconcileAll));
router.post("/deposits/truemoney/mock-ingest", protectedSite, canAny(["deposits.approve", "admin.manage"]), asyncHandler(truemoneyController.mockIngest));
router.post("/deposits/omise/mock-mark", protectedSite, canAny(["deposits.approve", "admin.manage"]), asyncHandler(omiseDepositController.mockMarkCharge));
// PromptPay QR (no-gateway) config: manage PromptPay IDs + timer.
router.get("/deposits/promptpay/config", protectedSite, canAny(["deposits.view", "settings.website.view", "admin.manage"]), asyncHandler(depositController.promptpayConfigGet));
router.post("/deposits/promptpay/config", protectedSite, canAny(["settings.website.update", "admin.manage"]), asyncHandler(depositController.promptpayConfigSave));

router.get("/withdrawals", protectedSite, can("withdrawals.view"), asyncHandler(withdrawController.listAdmin));
router.post("/withdrawals/:id/approve", protectedSite, can("withdrawals.approve"), requireStepUp(), asyncHandler(withdrawController.approve));
router.post("/withdrawals/:id/reject", protectedSite, can("withdrawals.approve"), asyncHandler(withdrawController.reject));
router.post("/withdrawals/:id/mark-paid", protectedSite, can("withdrawals.approve"), requireStepUp(), asyncHandler(withdrawController.markPaid));

router.get("/reports/summary", protectedSite, can("reports.view"), asyncHandler(adminController.reportSummary));
router.get("/reports/deposits", protectedSite, can("reports.view"), asyncHandler(adminController.reportDeposits));
router.get("/reports/withdrawals", protectedSite, can("reports.view"), asyncHandler(adminController.reportWithdrawals));
router.get("/reports/wallet-ledger", protectedSite, can("reports.view"), asyncHandler(adminController.reportWalletLedger));
router.get("/reports/reconciliation", protectedSite, can("reports.view"), asyncHandler(adminController.reportReconciliation));
router.get("/reports/overview", protectedSite, can("reports.view"), asyncHandler(adminController.reportOverview));
router.get("/reports/retention", protectedSite, can("reports.view"), asyncHandler(adminController.reportRetention));
router.get("/reports/top-players", protectedSite, can("reports.view"), asyncHandler(adminController.reportTopPlayers));
router.get("/promotions", protectedSite, can("settings.promotion.view"), asyncHandler(adminController.listPromotionConfigs));
router.post("/promotions/:id/dry-run", protectedSite, canAny(["settings.promotion.write", "settings.promotion.manage"]), asyncHandler(promotionAdminDryRunController.promotionAdminDryRun));
// Promotion admin CRUD (real write, local/mock, guarded + audited).
router.post("/promotions", protectedSite, canAny(["settings.promotion.write", "settings.promotion.manage"]), asyncHandler(promotionAdminController.create));
router.put("/promotions/:id", protectedSite, canAny(["settings.promotion.write", "settings.promotion.manage"]), asyncHandler(promotionAdminController.update));
router.put("/promotions/:id/status", protectedSite, canAny(["settings.promotion.write", "settings.promotion.manage"]), asyncHandler(promotionAdminController.setStatus));
router.delete("/promotions/:id", protectedSite, canAny(["settings.promotion.write", "settings.promotion.manage"]), asyncHandler(promotionAdminController.remove));
// Activity config (check-in / free-credit / ranking) - admin managed, member reads.
router.get("/activity-configs", protectedSite, canAny(["settings.website.view", "admin.manage"]), asyncHandler(activityConfigController.list));
router.get("/activity-configs/:key", protectedSite, canAny(["settings.website.view", "admin.manage"]), asyncHandler(activityConfigController.getOne));
router.get("/activity-configs/:key/history", protectedSite, canAny(["settings.website.view", "admin.manage"]), asyncHandler(activityConfigController.history));
router.put("/activity-configs/:key", protectedSite, canAny(["settings.website.update", "admin.manage"]), asyncHandler(activityConfigController.update));
router.post("/activity-configs/:key/rollback", protectedSite, canAny(["settings.website.update", "admin.manage"]), requireStepUp(), asyncHandler(activityConfigController.rollback));
// Ranking activity power: grant points to a member ("แจกแต้มเอง") + view a
// member's ranking (tier/power/activity breakdown). Tiers/weights/mode are
// edited via activity-configs "ranking".
router.post("/ranking/grant-points", protectedSite, canAny(["settings.website.update", "admin.manage"]), asyncHandler(rankingController.grantPoints));
router.get("/ranking/member/:userId", protectedSite, canAny(["members.view", "admin.manage"]), asyncHandler(rankingController.memberRankingAdmin));
// Affiliate / referral list (config edited via activity-configs "referral").
router.get("/referrals", protectedSite, canAny(["members.view", "admin.manage"]), asyncHandler(adminController.listReferrals));
// Loss rebate claims list (config edited via activity-configs "loss_rebate").
router.get("/rebate/claims", protectedSite, canAny(["members.view", "admin.manage"]), asyncHandler(adminController.listRebateClaims));
// Commission claims list (config edited via activity-configs "commission").
router.get("/commission/claims", protectedSite, canAny(["members.view", "admin.manage"]), asyncHandler(adminController.listCommissionClaims));
// Articles / CMS (บทความ) - admin authors, members read published ones.
router.get("/articles", protectedSite, canAny(["settings.website.view", "admin.manage"]), asyncHandler(articleAdminController.list));
router.post("/articles", protectedSite, canAny(["settings.website.update", "admin.manage"]), asyncHandler(articleAdminController.create));
router.put("/articles/:id", protectedSite, canAny(["settings.website.update", "admin.manage"]), asyncHandler(articleAdminController.update));
router.delete("/articles/:id", protectedSite, canAny(["settings.website.update", "admin.manage"]), asyncHandler(articleAdminController.remove));
// Tournaments (ทัวร์นาเมนต์) - leaderboard competitions with rank-range prizes.
router.get("/tournaments", protectedSite, canAny(["settings.website.view", "admin.manage"]), asyncHandler(tournamentAdminController.list));
router.post("/tournaments", protectedSite, canAny(["settings.website.update", "admin.manage"]), asyncHandler(tournamentAdminController.create));
router.put("/tournaments/:id", protectedSite, canAny(["settings.website.update", "admin.manage"]), asyncHandler(tournamentAdminController.update));
router.delete("/tournaments/:id", protectedSite, canAny(["settings.website.update", "admin.manage"]), asyncHandler(tournamentAdminController.remove));
// Bank SMS auto-deposit - devices, accounts, events, manual review.
router.get("/bank-sms/devices", protectedSite, canAny(["settings.website.view", "admin.manage"]), asyncHandler(bankSmsAdminController.listDevices));
router.patch("/bank-sms/devices/:id/status", protectedSite, canAny(["settings.website.update", "admin.manage"]), asyncHandler(bankSmsAdminController.setDeviceStatus));
router.get("/bank-sms/accounts", protectedSite, canAny(["settings.website.view", "admin.manage"]), asyncHandler(bankSmsAdminController.listAccounts));
router.post("/bank-sms/accounts", protectedSite, canAny(["settings.website.update", "admin.manage"]), asyncHandler(bankSmsAdminController.createAccount));
router.put("/bank-sms/accounts/:id", protectedSite, canAny(["settings.website.update", "admin.manage"]), asyncHandler(bankSmsAdminController.updateAccount));
router.delete("/bank-sms/accounts/:id", protectedSite, canAny(["settings.website.update", "admin.manage"]), asyncHandler(bankSmsAdminController.removeAccount));
router.get("/bank-sms/events", protectedSite, canAny(["settings.website.view", "admin.manage"]), asyncHandler(bankSmsAdminController.listEvents));
router.post("/bank-sms/events/:id/review", protectedSite, canAny(["settings.website.update", "admin.manage"]), asyncHandler(bankSmsAdminController.reviewEvent));
// Bank SMS generic webhooks (Flow B) - per-site ingest token management.
router.get("/bank-sms/webhooks", protectedSite, canAny(["settings.website.view", "admin.manage"]), asyncHandler(bankSmsAdminController.listWebhooks));
router.post("/bank-sms/webhooks", protectedSite, canAny(["settings.website.update", "admin.manage"]), asyncHandler(bankSmsAdminController.createWebhook));
router.put("/bank-sms/webhooks/:id", protectedSite, canAny(["settings.website.update", "admin.manage"]), asyncHandler(bankSmsAdminController.updateWebhook));
router.delete("/bank-sms/webhooks/:id", protectedSite, canAny(["settings.website.update", "admin.manage"]), asyncHandler(bankSmsAdminController.removeWebhook));
// Tenant authentication policy (phone signup / OTP / login mode) - admin managed.
router.get("/auth/policy", protectedSite, canAny(["settings.website.view", "admin.manage"]), asyncHandler(authPolicyAdminController.getPolicy));
router.put("/auth/policy", protectedSite, canAny(["settings.website.update", "admin.manage"]), asyncHandler(authPolicyAdminController.updatePolicy));
// Auth provider configuration (Telegram / Google / LINE / Twilio) - per-tenant,
// secret encrypted at rest. Admin managed.
router.get("/auth/providers", protectedSite, canAny(["settings.website.view", "admin.manage"]), asyncHandler(authProviderAdminController.list));
router.get("/auth/providers/:provider", protectedSite, canAny(["settings.website.view", "admin.manage"]), asyncHandler(authProviderAdminController.getOne));
router.put("/auth/providers/:provider", protectedSite, canAny(["settings.website.update", "admin.manage"]), asyncHandler(authProviderAdminController.update));
router.put("/auth/providers/:provider/secret", protectedSite, canAny(["settings.website.update", "admin.manage"]), asyncHandler(authProviderAdminController.setSecret));
router.post("/auth/providers/:provider/test", protectedSite, canAny(["settings.website.update", "admin.manage"]), asyncHandler(authProviderAdminController.test));
router.post("/auth/providers/:provider/activate", protectedSite, canAny(["settings.website.update", "admin.manage"]), asyncHandler(authProviderAdminController.activate));
router.post("/auth/providers/:provider/status", protectedSite, canAny(["settings.website.update", "admin.manage"]), asyncHandler(authProviderAdminController.setStatus));
// Shop admin CRUD
router.get("/shop/items", protectedSite, canAny(["settings.website.view", "admin.manage"]), asyncHandler(shopController.adminList));
router.post("/shop/items", protectedSite, canAny(["settings.website.update", "admin.manage"]), asyncHandler(shopController.adminCreate));
router.put("/shop/items/:id", protectedSite, canAny(["settings.website.update", "admin.manage"]), asyncHandler(shopController.adminUpdate));
router.delete("/shop/items/:id", protectedSite, canAny(["settings.website.update", "admin.manage"]), asyncHandler(shopController.adminDelete));
// Mystery box admin CRUD
router.get("/mystery-boxes", protectedSite, canAny(["settings.website.view", "admin.manage"]), asyncHandler(mysteryBoxController.adminList));
router.post("/mystery-boxes", protectedSite, canAny(["settings.website.update", "admin.manage"]), asyncHandler(mysteryBoxController.adminCreate));
router.put("/mystery-boxes/:id", protectedSite, canAny(["settings.website.update", "admin.manage"]), asyncHandler(mysteryBoxController.adminUpdate));
router.delete("/mystery-boxes/:id", protectedSite, canAny(["settings.website.update", "admin.manage"]), asyncHandler(mysteryBoxController.adminDelete));

// Activity history views (read-only) + free-credit config.
router.get("/shop/redemptions", protectedSite, canAny(["settings.website.view", "admin.manage"]), asyncHandler(shopController.adminRedemptions));
router.get("/mystery-boxes/opens", protectedSite, canAny(["settings.website.view", "admin.manage"]), asyncHandler(mysteryBoxController.adminOpens));
router.get("/checkin/records", protectedSite, canAny(["settings.website.view", "admin.manage"]), asyncHandler(checkinAdminController.adminRecords));
router.get("/free-credit/claims", protectedSite, canAny(["settings.website.view", "admin.manage"]), asyncHandler(freeCreditAdminController.adminClaims));
router.get("/free-credit/config", protectedSite, canAny(["settings.website.view", "admin.manage"]), asyncHandler(freeCreditAdminController.adminGetConfig));
router.put("/free-credit/config", protectedSite, canAny(["settings.website.update", "admin.manage"]), asyncHandler(freeCreditAdminController.adminSetConfig));

router.get("/code-center/campaigns", protectedSite, can("code_center.view"), asyncHandler(codeCenterController.adminListCampaigns));
router.post("/code-center/campaigns", protectedSite, can("code_center.manage"), asyncHandler(codeCenterController.adminCreateCampaign));
router.post("/code-center/campaigns/:id/codes", protectedSite, can("code_center.manage"), asyncHandler(codeCenterController.adminGenerateCodes));
router.get("/code-center/campaigns/:id/codes", protectedSite, can("code_center.view"), asyncHandler(codeCenterController.adminListCodes));
router.delete("/code-center/campaigns/:id", protectedSite, can("code_center.manage"), asyncHandler(codeCenterController.adminDeleteCampaign));
router.get("/code-center/redeem-logs", protectedSite, can("code_center.view"), asyncHandler(codeCenterController.adminRedeemLogs));

// Expenses (รายจ่าย). Finance/report roles may view + manage. Reuses the same
// permission gate as the report endpoints (members.view OR admin.manage).
router.get("/expenses", protectedSite, canAny(["members.view", "admin.manage"]), asyncHandler(adminExpenseController.listExpenses));
router.post("/expenses", protectedSite, canAny(["members.view", "admin.manage"]), asyncHandler(adminExpenseController.createExpense));
router.delete("/expenses/:id", protectedSite, canAny(["members.view", "admin.manage"]), asyncHandler(adminExpenseController.deleteExpense));

// Image upload (site logo/banner/background). Base64 data URL -> saved file ->
// URL served at /uploads. Gated by the same permission as website settings.
router.post("/uploads/image", protectedSite, canAny(["settings.website.update", "admin.manage"]), asyncHandler(adminUploadController.uploadImage));

module.exports = router;
