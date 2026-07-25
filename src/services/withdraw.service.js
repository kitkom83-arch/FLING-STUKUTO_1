const prisma = require("../config/prisma");
const { assertPositiveAmount } = require("../utils/money");
const { transactionId } = require("../utils/ids");
const { createWalletMovement, ensureWallet } = require("./wallet.service");
const { logAdminAction } = require("./adminLog.service");
const { cleanSearch, pagination } = require("../utils/query");
const turnoverService = require("./turnover.service");

// Read admin-configured withdraw limits from SiteSetting.metadata.system.
// { minWithdraw, maxWithdraw, withdrawPerDay } — 0/absent means "no limit".
async function getSystemLimits(siteId) {
  try {
    const setting = await prisma.siteSetting.findUnique({ where: { siteId } });
    const meta = (setting && setting.metadata && typeof setting.metadata === "object") ? setting.metadata : {};
    const sys = (meta.system && typeof meta.system === "object") ? meta.system : {};
    const num = (v) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : 0; };
    return { minWithdraw: num(sys.minWithdraw), maxWithdraw: num(sys.maxWithdraw), withdrawPerDay: num(sys.withdrawPerDay) };
  } catch (_e) {
    return { minWithdraw: 0, maxWithdraw: 0, withdrawPerDay: 0 };
  }
}

async function createWithdrawal(userId, siteId, data) {
  const amount = assertPositiveAmount(data.amount);
  const account = await prisma.userBankAccount.findFirst({
    where: { id: data.user_bank_account_id, userId, siteId, status: "approved" },
  });
  if (!account) {
    const error = new Error("Approved bank account not found");
    error.statusCode = 404;
    throw error;
  }

  // Block withdrawals while the member still has unmet turnover requirements.
  await turnoverService.assertWithdrawAllowed(userId, siteId);

  // Enforce admin-configured min/max amount + per-day count limits (server-side,
  // so the frontend hints can't be bypassed).
  const limits = await getSystemLimits(siteId);
  const amountNum = Number(amount);
  if (limits.minWithdraw > 0 && amountNum < limits.minWithdraw) {
    const error = new Error(`ถอนขั้นต่ำ ${limits.minWithdraw.toFixed(2)} บาท`);
    error.statusCode = 400;
    throw error;
  }
  if (limits.maxWithdraw > 0 && amountNum > limits.maxWithdraw) {
    const error = new Error(`ถอนสูงสุด ${limits.maxWithdraw.toFixed(2)} บาท`);
    error.statusCode = 400;
    throw error;
  }
  if (limits.withdrawPerDay > 0) {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    // Count today's withdrawals that are not rejected/cancelled (they still
    // consume a daily slot while pending or approved/paid).
    const todayCount = await prisma.withdrawTransaction.count({
      where: {
        userId,
        siteId,
        createdAt: { gte: startOfDay },
        status: { notIn: ["rejected", "cancelled", "canceled"] },
      },
    });
    if (todayCount >= limits.withdrawPerDay) {
      const error = new Error(`ถอนได้สูงสุด ${limits.withdrawPerDay} ครั้งต่อวัน (วันนี้ถอนครบแล้ว)`);
      error.statusCode = 400;
      throw error;
    }
  }

  const wallet = await ensureWallet(userId, prisma, siteId);
  if (wallet.balance.lt(amount)) {
    const error = new Error("Insufficient wallet balance");
    error.statusCode = 400;
    throw error;
  }

  return prisma.withdrawTransaction.create({
    data: {
      siteId,
      transactionId: transactionId("PGW"),
      userId,
      userBankAccountId: account.id,
      amount,
      note: data.note || null,
      status: "pending",
    },
    include: { userBankAccount: true },
  });
}

async function listUserWithdrawals(userId, siteId) {
  return prisma.withdrawTransaction.findMany({
    where: { userId, siteId },
    include: { userBankAccount: true },
    orderBy: { createdAt: "desc" },
  });
}

async function listWithdrawals(query = {}, siteId = null) {
  const { skip, take } = pagination(query, { limit: 100, maxLimit: 200 });
  const search = cleanSearch(query.search);
  const where = { ...(siteId ? { siteId } : {}) };
  if (query.status) where.status = String(query.status);
  if (search) {
    where.OR = [
      { transactionId: { contains: search, mode: "insensitive" } },
      { userId: { contains: search, mode: "insensitive" } },
      { user: { is: { OR: [
        { username: { contains: search, mode: "insensitive" } },
        { phone: { contains: search, mode: "insensitive" } },
      ] } } },
      { userBankAccount: { is: { OR: [
        { bankCode: { contains: search, mode: "insensitive" } },
        { accountNumber: { contains: search, mode: "insensitive" } },
        { accountName: { contains: search, mode: "insensitive" } },
      ] } } },
    ];
  }
  const rows = await prisma.withdrawTransaction.findMany({
    where,
    include: { user: true, userBankAccount: true },
    orderBy: { createdAt: "desc" },
    skip,
    take,
  });

  // Attach a lightweight turnover snapshot per member so the backoffice can
  // see whether the member has met their wagering requirement before an admin
  // approves the withdrawal. Cached per userId to avoid duplicate queries.
  const cache = new Map();
  for (const row of rows) {
    if (!row.userId) continue;
    if (!cache.has(row.userId)) {
      try {
        const summary = await turnoverService.turnoverSummary(row.userId, row.siteId);
        cache.set(row.userId, {
          turnoverMet: !summary.hasActive,
          turnoverRemaining: summary.remaining,
          turnoverRequired: summary.requiredTotal,
          turnoverCurrent: summary.currentTotal,
        });
      } catch (_e) {
        cache.set(row.userId, null);
      }
    }
    row.turnover = cache.get(row.userId);
  }

  return rows;
}

async function approveWithdrawal({ id, admin, req, note, siteId = null }) {
  return prisma.$transaction(async (tx) => {
    const before = await tx.withdrawTransaction.findFirst({
      where: { id, ...(siteId ? { siteId } : {}) },
    });
    if (!before) {
      const error = new Error("Withdrawal not found");
      error.statusCode = 404;
      throw error;
    }
    if (before.status !== "pending") {
      const error = new Error("Withdrawal is not pending");
      error.statusCode = 400;
      throw error;
    }

    const movement = await createWalletMovement({
      tx,
      userId: before.userId,
      siteId: before.siteId,
      type: "withdraw",
      amount: before.amount,
      referenceType: "withdraw",
      referenceId: before.id,
      createdByType: "admin",
      createdById: admin.id,
      note: note || `Withdrawal approved ${before.transactionId}`,
      transactionPrefix: "WLG",
    });

    const after = await tx.withdrawTransaction.update({
      where: { id },
      data: {
        status: "approved",
        approvedById: admin.id,
        approvedAt: new Date(),
      },
    });

    await logAdminAction({
      tx,
      admin,
      action: "withdraw.approve",
      targetType: "withdraw",
      targetId: id,
      before,
      after: { withdrawal: after, ledger: movement.ledger },
      metadata: { reason: note || null },
      req,
      siteId: before.siteId,
    });

    return { withdrawal: after, wallet: movement.wallet, ledger: movement.ledger };
  });
}

async function rejectWithdrawal({ id, rejectReason, admin, req, siteId = null }) {
  if (!rejectReason) {
    const error = new Error("reject_reason is required");
    error.statusCode = 400;
    throw error;
  }

  return prisma.$transaction(async (tx) => {
    const before = await tx.withdrawTransaction.findFirst({
      where: { id, ...(siteId ? { siteId } : {}) },
    });
    if (!before) {
      const error = new Error("Withdrawal not found");
      error.statusCode = 404;
      throw error;
    }
    if (before.status !== "pending") {
      const error = new Error("Only pending withdrawal can be rejected");
      error.statusCode = 400;
      throw error;
    }

    const after = await tx.withdrawTransaction.update({
      where: { id },
      data: { status: "rejected", rejectReason },
    });

    await logAdminAction({
      tx,
      admin,
      action: "withdraw.reject",
      targetType: "withdraw",
      targetId: id,
      before,
      after,
      req,
      siteId: before.siteId,
    });

    return after;
  });
}

async function markWithdrawalPaid({ id, admin, req, note, siteId = null }) {
  return prisma.$transaction(async (tx) => {
    const before = await tx.withdrawTransaction.findFirst({
      where: { id, ...(siteId ? { siteId } : {}) },
    });
    if (!before) {
      const error = new Error("Withdrawal not found");
      error.statusCode = 404;
      throw error;
    }
    if (before.status !== "approved") {
      const error = new Error("Withdrawal must be approved before mark-paid");
      error.statusCode = 400;
      throw error;
    }

    const after = await tx.withdrawTransaction.update({
      where: { id },
      data: {
        status: "paid",
        paidById: admin.id,
        paidAt: new Date(),
      },
    });

    await logAdminAction({
      tx,
      admin,
      action: "withdraw.mark_paid",
      targetType: "withdraw",
      targetId: id,
      before,
      after,
      metadata: { reason: note || null },
      req,
      siteId: before.siteId,
    });

    return after;
  });
}

module.exports = {
  createWithdrawal,
  listUserWithdrawals,
  listWithdrawals,
  approveWithdrawal,
  rejectWithdrawal,
  markWithdrawalPaid,
};
