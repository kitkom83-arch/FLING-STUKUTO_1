const prisma = require("../config/prisma");
const { assertPositiveAmount, toDecimal } = require("../utils/money");
const { transactionId } = require("../utils/ids");
const { createWalletMovement } = require("./wallet.service");
const { logAdminAction } = require("./adminLog.service");
const { cleanSearch, pagination } = require("../utils/query");

// Read admin-configured deposit limits from SiteSetting.metadata.system.
// { minDeposit, maxDeposit } — 0/absent means "no limit".
async function getDepositLimits(siteId) {
  try {
    const setting = await prisma.siteSetting.findUnique({ where: { siteId } });
    const meta = (setting && setting.metadata && typeof setting.metadata === "object") ? setting.metadata : {};
    const sys = (meta.system && typeof meta.system === "object") ? meta.system : {};
    const num = (v) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : 0; };
    return { minDeposit: num(sys.minDeposit), maxDeposit: num(sys.maxDeposit) };
  } catch (_e) {
    return { minDeposit: 0, maxDeposit: 0 };
  }
}

async function createDeposit(userId, siteId, data) {
  const amount = assertPositiveAmount(data.amount);

  // The member must have at least one APPROVED bank account before depositing
  // (slip / QR / any channel): a pending account means the name/phone are not
  // yet verified, so an incoming transfer can't be reliably matched.
  const approvedAcct = await prisma.userBankAccount.count({
    where: { userId, siteId, status: "approved" },
  });
  if (approvedAcct < 1) {
    const error = new Error("บัญชีของคุณยังรอแอดมินอนุมัติ กรุณารอการอนุมัติก่อนทำรายการฝาก");
    error.statusCode = 403;
    throw error;
  }

  // Enforce admin-configured deposit min/max (server-side, can't be bypassed).
  const dlimits = await getDepositLimits(siteId);
  const amtNum = Number(amount);
  if (dlimits.minDeposit > 0 && amtNum < dlimits.minDeposit) {
    const error = new Error(`ฝากขั้นต่ำ ${dlimits.minDeposit.toFixed(2)} บาท`);
    error.statusCode = 400;
    throw error;
  }
  if (dlimits.maxDeposit > 0 && amtNum > dlimits.maxDeposit) {
    const error = new Error(`ฝากสูงสุด ${dlimits.maxDeposit.toFixed(2)} บาท`);
    error.statusCode = 400;
    throw error;
  }
  if (data.bank_account_id) {
    const account = await prisma.userBankAccount.findFirst({
      where: { id: data.bank_account_id, userId, siteId },
    });
    if (!account) {
      const error = new Error("Bank account not found");
      error.statusCode = 404;
      throw error;
    }
  }

  if (data.promotion_id) {
    const promotion = await prisma.promotion.findFirst({
      where: { id: data.promotion_id, siteId, status: "active" },
    });
    if (!promotion) {
      const error = new Error("Promotion not found");
      error.statusCode = 404;
      throw error;
    }
  }

  // SLIP anti-duplicate: a member may not submit a NEW slip deposit while a
  // previous one is still awaiting review (admin hasn't cleared it). This stops
  // slip spam. Detected by the Thai word "สลิป" in the channel + pending status.
  const isSlipChannel = String(data.channel || "").includes("สลิป");
  if (isSlipChannel) {
    const existing = await prisma.depositTransaction.findFirst({
      where: { siteId, userId, channel: { contains: "สลิป" }, status: { in: ["pending", "checking"] } },
      select: { id: true },
    });
    if (existing) {
      const error = new Error("มีรายการแนบสลิปที่รอตรวจสอบอยู่แล้ว กรุณารอแอดมินตรวจสอบก่อนแนบใหม่");
      error.statusCode = 409;
      throw error;
    }
  }

  return prisma.depositTransaction.create({
    data: {
      siteId,
      transactionId: transactionId("PGD"),
      userId,
      amount,
      channel: data.channel,
      bankAccountId: data.bank_account_id || null,
      promotionId: data.promotion_id || null,
      slipFileUrl: data.slip_file_url || null,
      note: data.note || null,
      status: "pending",
    },
  });
}

async function listUserDeposits(userId, siteId) {
  return prisma.depositTransaction.findMany({
    where: { userId, siteId },
    orderBy: { createdAt: "desc" },
    include: { promotion: true, bankAccount: true },
  });
}

async function listDeposits(query = {}, siteId = null) {
  const { skip, take } = pagination(query, { limit: 100, maxLimit: 200 });
  const search = cleanSearch(query.search);
  const where = { ...(siteId ? { siteId } : {}) };
  if (query.status) where.status = String(query.status);
  if (search) {
    where.OR = [
      { transactionId: { contains: search, mode: "insensitive" } },
      { channel: { contains: search, mode: "insensitive" } },
      { userId: { contains: search, mode: "insensitive" } },
      { user: { is: { OR: [
        { username: { contains: search, mode: "insensitive" } },
        { phone: { contains: search, mode: "insensitive" } },
      ] } } },
    ];
  }
  return prisma.depositTransaction.findMany({
    where,
    include: { user: true, promotion: true, bankAccount: true },
    orderBy: { createdAt: "desc" },
    skip,
    take,
  });
}

async function approveDeposit({ id, admin, req, note, siteId = null }) {
  return prisma.$transaction(async (tx) => {
    const before = await tx.depositTransaction.findFirst({
      where: { id, ...(siteId ? { siteId } : {}) },
    });
    if (!before) {
      const error = new Error("Deposit not found");
      error.statusCode = 404;
      throw error;
    }
    if (before.status !== "pending" && before.status !== "checking") {
      const error = new Error("Deposit is not pending");
      error.statusCode = 400;
      throw error;
    }

    // For a PromptPay QR deposit, never approve one whose QR has already expired
    // (the member's QR is dead / they cancelled). Guards the "กดยกเลิกแล้วยัง
    // approve ได้" bug: an expired/cancelled QR must not credit.
    if (before.channel === "promptpay-qr") {
      let marker = null;
      try { marker = JSON.parse(before.note || "{}"); } catch (_e) { marker = null; }
      const exp = marker && marker.expiresAt ? new Date(marker.expiresAt).getTime() : 0;
      if (exp && exp < Date.now()) {
        await tx.depositTransaction.update({
          where: { id: before.id },
          data: { status: "auto_rejected", rejectReason: "หมดเวลาชำระ (QR expired) — อนุมัติไม่ได้" },
        });
        const error = new Error("QR หมดเวลาแล้ว อนุมัติไม่ได้ (ให้สมาชิกสร้างยอดใหม่)");
        error.statusCode = 400;
        throw error;
      }
    }

    const movement = await createWalletMovement({
      tx,
      userId: before.userId,
      siteId: before.siteId,
      type: "deposit",
      amount: before.amount,
      referenceType: "deposit",
      referenceId: before.id,
      createdByType: "admin",
      createdById: admin.id,
      note: note || `Deposit approved ${before.transactionId}`,
      transactionPrefix: "WLG",
    });

    const after = await tx.depositTransaction.update({
      where: { id },
      data: {
        status: "approved",
        approvedById: admin.id,
        approvedAt: new Date(),
      },
    });

    // Apply any linked deposit promotion (bonus + turnover from the real amount).
    // Lazy require avoids a circular dependency (promotion.service → wallet.service).
    let promoResult = null;
    try {
      const promotionService = require("./promotion.service");
      promoResult = await promotionService.applyDepositPromotion(tx, after);
    } catch (_e) {
      promoResult = null;
    }

    // Reward the referrer if this deposit qualifies the referred member.
    // Lazy require + fail-soft so referral never blocks a deposit approval.
    let referralResult = null;
    try {
      const referralService = require("./referral.service");
      referralResult = await referralService.awardOnQualifyingDeposit({
        tx,
        siteId: before.siteId,
        referredUserId: before.userId,
        depositAmount: before.amount,
        req,
      });
    } catch (_e) {
      referralResult = null;
    }

    // ฝากรับแต้ม (deposit-earns-points). If enabled, the member earns points for
    // this approved deposit. Written directly in this tx (like the referral hook)
    // so it's atomic with the deposit + never opens a nested transaction.
    let depositPointsResult = null;
    try {
      const activityConfig = require("./activityConfig.service");
      const cfg = await activityConfig.get(before.siteId, "deposit_points");
      const v = (cfg && cfg.value) || {};
      const enabled = cfg && cfg.enabled !== false;
      if (enabled) {
        const perAmount = Math.max(0, Number(v.perAmount || 0));
        const pointsPer = Math.max(0, Number(v.pointsPer || 0));
        const bonusMode = ["both", "bonus", "nobonus"].includes(v.bonusMode) ? v.bonusMode : "both";
        // Did this deposit carry a bonus? (promotion applied above.)
        const hadBonus = Boolean(before.promotionId) || Boolean(promoResult && promoResult.bonusAmount);
        const modeOk = bonusMode === "both" || (bonusMode === "bonus" && hadBonus) || (bonusMode === "nobonus" && !hadBonus);
        if (perAmount > 0 && pointsPer > 0 && modeOk) {
          let earn = Math.floor((Number(before.amount) / perAmount)) * pointsPer;
          const maxPerUser = Math.max(0, Number(v.maxPerUser || 0));
          if (earn > 0 && maxPerUser > 0) {
            // Cap lifetime accrual from this feature (referenceType deposit_points).
            const prior = await tx.pointLedger.aggregate({
              where: { userId: before.userId, siteId: before.siteId, referenceType: "deposit_points" },
              _sum: { amount: true },
            });
            const already = Number((prior._sum && prior._sum.amount) || 0);
            const remaining = maxPerUser - already;
            if (remaining <= 0) earn = 0;
            else if (earn > remaining) earn = remaining;
          }
          if (earn > 0) {
            const u = await tx.user.findFirst({ where: { id: before.userId } });
            const beforePts = toDecimal(u.points);
            const afterPts = beforePts.plus(earn);
            await tx.user.update({ where: { id: before.userId }, data: { points: afterPts } });
            await tx.pointLedger.create({
              data: {
                userId: before.userId,
                siteId: before.siteId,
                before: beforePts,
                amount: earn,
                after: afterPts,
                reason: `ฝากรับแต้ม (${before.transactionId})`,
                referenceType: "deposit_points",
                referenceId: before.id,
                createdByType: "system",
                createdById: admin.id,
              },
            });
            depositPointsResult = { earned: earn };
          }
        }
      }
    } catch (_e) {
      depositPointsResult = null; // fail-soft: never block a deposit approval
    }

    await logAdminAction({
      tx,
      admin,
      action: "deposit.approve",
      targetType: "deposit",
      targetId: id,
      before,
      after: { deposit: after, ledger: movement.ledger, promotion: promoResult, referral: referralResult, depositPoints: depositPointsResult },
      metadata: { reason: note || null },
      req,
      siteId: before.siteId,
    });

    return { deposit: after, wallet: movement.wallet, ledger: movement.ledger, promotion: promoResult, referral: referralResult };
  });
}

async function rejectDeposit({ id, rejectReason, admin, req, siteId = null }) {
  if (!rejectReason) {
    const error = new Error("reject_reason is required");
    error.statusCode = 400;
    throw error;
  }

  return prisma.$transaction(async (tx) => {
    const before = await tx.depositTransaction.findFirst({
      where: { id, ...(siteId ? { siteId } : {}) },
    });
    if (!before) {
      const error = new Error("Deposit not found");
      error.statusCode = 404;
      throw error;
    }
    if (before.status !== "pending" && before.status !== "checking") {
      const error = new Error("Deposit is not pending");
      error.statusCode = 400;
      throw error;
    }

    const after = await tx.depositTransaction.update({
      where: { id },
      data: { status: "rejected", rejectReason },
    });

    await logAdminAction({
      tx,
      admin,
      action: "deposit.reject",
      targetType: "deposit",
      targetId: id,
      before,
      after,
      req,
      siteId: before.siteId,
    });

    return after;
  });
}

// Ops summary: count deposits grouped by status + a few auto-deposit specifics,
// so the admin dashboard can show how many were auto-approved / held / rejected.
async function depositStats(siteId = null, query = {}) {
  const where = { ...(siteId ? { siteId } : {}) };
  if (query.channel) where.channel = String(query.channel);
  const grouped = await prisma.depositTransaction.groupBy({
    by: ["status"],
    where,
    _count: { _all: true },
    _sum: { amount: true },
  });
  const byStatus = {};
  let total = 0;
  for (const g of grouped) {
    byStatus[g.status] = { count: g._count._all, amount: g._sum.amount ? String(g._sum.amount) : "0.00" };
    total += g._count._all;
  }
  // Auto channels = anything not the manual channels.
  const autoChannels = ["slip", "truemoney", "truemoney_webhook", "truemoney_gift", "omise_promptpay"];
  const autoHeld = await prisma.depositTransaction.count({
    where: { ...where, status: "checking", channel: { in: autoChannels } },
  });
  return {
    total,
    byStatus,
    autoHeld,
    // Convenience shortcuts used by the dashboard cards.
    pending: (byStatus.pending && byStatus.pending.count) || 0,
    autoApproved: (byStatus.auto_approved && byStatus.auto_approved.count) || 0,
    checking: (byStatus.checking && byStatus.checking.count) || 0,
    autoRejected: (byStatus.auto_rejected && byStatus.auto_rejected.count) || 0,
    approved: (byStatus.approved && byStatus.approved.count) || 0,
    rejected: (byStatus.rejected && byStatus.rejected.count) || 0,
  };
}

// Universal "reconcile / retry" for an auto-deposit that is stuck in pending or
// checking. Routes to the correct provider service by the deposit's channel.
// (Lazy-require the provider services to avoid circular deps.)
async function reconcileDepositById({ id, siteId, admin, req }) {
  const deposit = await prisma.depositTransaction.findFirst({ where: { id, ...(siteId ? { siteId } : {}) } });
  if (!deposit) { const e = new Error("Deposit not found"); e.statusCode = 404; throw e; }

  let result;
  if (deposit.channel === "omise_promptpay") {
    // eslint-disable-next-line global-require
    const omise = require("./omiseDeposit.service");
    result = await omise.pollDeposit({ depositId: id, userId: deposit.userId, siteId });
  } else if (deposit.channel === "truemoney") {
    // eslint-disable-next-line global-require
    const tmn = require("./truemoneyDeposit.service");
    result = await tmn.reconcileDeposit({ depositId: id, userId: deposit.userId, siteId });
  } else if (deposit.channel === "truemoney_webhook") {
    // eslint-disable-next-line global-require
    const wh = require("./truemoneyWebhook.service");
    // No direct per-deposit reconcile; unmatched transfers are matched on arrival.
    // Re-run the declare-style match by looking for a matching stored transfer.
    result = { ok: true, matched: false, reason: "webhook_no_manual_reconcile" };
    void wh;
  } else if (deposit.channel === "slip") {
    result = { ok: true, matched: false, reason: "slip_reverify_needs_new_slip" };
  } else {
    result = { ok: true, matched: false, reason: "manual_channel" };
  }

  await logAdminAction({
    admin, action: "deposit.reconcile", targetType: "deposit", targetId: id, siteId,
    after: { status: result && (result.status || (result.deposit && result.deposit.status)), reason: result && result.reason }, req,
  });
  return result;
}

module.exports = {
  createDeposit,
  listUserDeposits,
  listDeposits,
  approveDeposit,
  rejectDeposit,
  depositStats,
  reconcileDepositById,
};
