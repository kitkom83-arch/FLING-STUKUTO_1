const prisma = require("../config/prisma");
const { assertPositiveAmount } = require("../utils/money");
const { transactionId } = require("../utils/ids");
const { createWalletMovement } = require("./wallet.service");
const { logAdminAction } = require("./adminLog.service");
const { cleanSearch, pagination } = require("../utils/query");
const {
  normalizeIdempotencyKey,
  normalizeOptionalPersistedText,
  buildMoneyRequestHash,
  assertIdempotentReplay,
  assertTransition,
} = require("./moneyLedgerInvariant.service");

function normalizeWithdrawalRequest(userId, siteId, data) {
  const amount = assertPositiveAmount(data.amount);
  const idempotencyKey = normalizeIdempotencyKey(data.idempotency_key);
  const note = normalizeOptionalPersistedText(data.note, "note");
  const requestHash = buildMoneyRequestHash({
    siteId,
    userId,
    amount,
    bankAccountId: data.user_bank_account_id,
    note,
  });
  return { amount, idempotencyKey, requestHash, note };
}

async function createWithdrawal(userId, siteId, data) {
  const { amount, idempotencyKey, requestHash, note } =
    normalizeWithdrawalRequest(userId, siteId, data);
  const existing = await prisma.withdrawTransaction.findFirst({
    where: { siteId, userId, idempotencyKey },
    include: { userBankAccount: true },
  });
  if (existing) {
    assertIdempotentReplay(existing.requestHash, requestHash);
    return existing;
  }

  try {
    return await prisma.$transaction(async (tx) => {
      const account = await tx.userBankAccount.findFirst({
        where: { id: data.user_bank_account_id, userId, siteId, status: "approved" },
      });
      if (!account) {
        const error = new Error("Approved bank account not found");
        error.statusCode = 404;
        throw error;
      }

      const withdrawal = await tx.withdrawTransaction.create({
        data: {
          siteId,
          transactionId: transactionId("PGW"),
          userId,
          userBankAccountId: account.id,
          amount,
          note,
          idempotencyKey,
          requestHash,
          status: "pending",
        },
        include: { userBankAccount: true },
      });
      await createWalletMovement({
        tx,
        userId,
        siteId,
        type: "withdraw",
        amount,
        referenceType: "withdraw_reservation",
        referenceId: withdrawal.id,
        createdByType: "user",
        createdById: userId,
        note: `Withdrawal reserved ${withdrawal.transactionId}`,
      });
      return withdrawal;
    });
  } catch (error) {
    if (error.code !== "P2002") throw error;
    const replay = await prisma.withdrawTransaction.findFirst({
      where: { siteId, userId, idempotencyKey },
      include: { userBankAccount: true },
    });
    if (!replay) throw error;
    assertIdempotentReplay(replay.requestHash, requestHash);
    return replay;
  }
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
  return prisma.withdrawTransaction.findMany({
    where,
    include: { user: true, userBankAccount: true },
    orderBy: { createdAt: "desc" },
    skip,
    take,
  });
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
      if (before.status === "approved") return { withdrawal: before };
      assertTransition("withdrawal", before.status, "approved");
    }
    assertTransition("withdrawal", before.status, "approved");

    const claimed = await tx.withdrawTransaction.updateMany({
      where: { id, siteId: before.siteId, status: "pending" },
      data: {
        status: "approved",
        approvedById: admin.id,
        approvedAt: new Date(),
      },
    });
    if (claimed.count !== 1) {
      const error = new Error("Withdrawal transition was already claimed");
      error.statusCode = 409;
      error.code = "MONEY_TRANSITION_CONFLICT";
      throw error;
    }
    const after = await tx.withdrawTransaction.findUnique({ where: { id } });

    await logAdminAction({
      tx,
      admin,
      action: "withdraw.approve",
      targetType: "withdraw",
      targetId: id,
      before,
      after,
      req,
      siteId: before.siteId,
    });

    return { withdrawal: after };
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
      if (before.status === "rejected" && before.rejectReason === rejectReason) return before;
      assertTransition("withdrawal", before.status, "rejected");
    }
    assertTransition("withdrawal", before.status, "rejected");

    const claimed = await tx.withdrawTransaction.updateMany({
      where: { id, siteId: before.siteId, status: "pending" },
      data: { status: "rejected", rejectReason },
    });
    if (claimed.count !== 1) {
      const error = new Error("Withdrawal transition was already claimed");
      error.statusCode = 409;
      error.code = "MONEY_TRANSITION_CONFLICT";
      throw error;
    }
    const movement = await createWalletMovement({
      tx,
      userId: before.userId,
      siteId: before.siteId,
      type: "withdraw_release",
      amount: before.amount,
      referenceType: "withdraw_release",
      referenceId: before.id,
      createdByType: "admin",
      createdById: admin.id,
      note: `Withdrawal reservation released ${before.transactionId}`,
    });
    const after = await tx.withdrawTransaction.findUnique({ where: { id } });

    await logAdminAction({
      tx,
      admin,
      action: "withdraw.reject",
      targetType: "withdraw",
      targetId: id,
      before,
      after: { withdrawal: after, ledger: movement.ledger },
      req,
      siteId: before.siteId,
    });

    return after;
  });
}

async function markWithdrawalPaid({ id, admin, req, siteId = null }) {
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
      if (before.status === "paid") return before;
      assertTransition("withdrawal", before.status, "paid");
    }
    assertTransition("withdrawal", before.status, "paid");

    const claimed = await tx.withdrawTransaction.updateMany({
      where: { id, siteId: before.siteId, status: "approved" },
      data: {
        status: "paid",
        paidById: admin.id,
        paidAt: new Date(),
      },
    });
    if (claimed.count !== 1) {
      const error = new Error("Withdrawal transition was already claimed");
      error.statusCode = 409;
      error.code = "MONEY_TRANSITION_CONFLICT";
      throw error;
    }
    const after = await tx.withdrawTransaction.findUnique({ where: { id } });

    await logAdminAction({
      tx,
      admin,
      action: "withdraw.mark_paid",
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

module.exports = {
  normalizeWithdrawalRequest,
  createWithdrawal,
  listUserWithdrawals,
  listWithdrawals,
  approveWithdrawal,
  rejectWithdrawal,
  markWithdrawalPaid,
};
