const prisma = require("../config/prisma");
const { toDecimal } = require("../utils/money");

function sumDecimals(rows, field = "amount") {
  return rows.reduce((total, row) => total.plus(toDecimal(row[field] || "0.00")), toDecimal("0.00"));
}

async function summary(siteId = null) {
  const siteWhere = siteId ? { siteId } : {};
  const [
    memberCount,
    approvedDeposits,
    paidWithdrawals,
    bonusLedgers,
    pendingDepositCount,
    pendingWithdrawCount,
    mockBets,
  ] = await Promise.all([
    prisma.user.count({ where: siteWhere }),
    prisma.depositTransaction.findMany({ where: { ...siteWhere, status: "approved" }, select: { amount: true } }),
    prisma.withdrawTransaction.findMany({ where: { ...siteWhere, status: { in: ["approved", "paid"] } }, select: { amount: true } }),
    prisma.walletLedger.findMany({
      where: { ...siteWhere, type: { in: ["bonus", "promotion_bonus", "cashback", "commission"] } },
      select: { amount: true },
    }),
    prisma.depositTransaction.count({ where: { ...siteWhere, status: "pending" } }),
    prisma.withdrawTransaction.count({ where: { ...siteWhere, status: "pending" } }),
    prisma.gameBetHistoryMock.findMany({ where: siteWhere, select: { profitAmount: true } }),
  ]);

  return {
    member_count: memberCount,
    total_deposit: sumDecimals(approvedDeposits),
    total_withdraw: sumDecimals(paidWithdrawals),
    total_bonus: sumDecimals(bonusLedgers),
    total_profit_mock: sumDecimals(mockBets, "profitAmount"),
    pending_deposit_count: pendingDepositCount,
    pending_withdraw_count: pendingWithdrawCount,
  };
}

async function deposits(query = {}, siteId = null) {
  const where = { ...(siteId ? { siteId } : {}) };
  if (query.status) where.status = query.status;
  return prisma.depositTransaction.findMany({
    where,
    include: { user: true, bankAccount: true, promotion: true },
    orderBy: { createdAt: "desc" },
    take: Math.min(Number(query.limit || 100), 200),
  });
}

async function withdrawals(query = {}, siteId = null) {
  const where = { ...(siteId ? { siteId } : {}) };
  if (query.status) where.status = query.status;
  return prisma.withdrawTransaction.findMany({
    where,
    include: { user: true, userBankAccount: true },
    orderBy: { createdAt: "desc" },
    take: Math.min(Number(query.limit || 100), 200),
  });
}

async function walletLedger(query = {}, siteId = null) {
  const where = { ...(siteId ? { siteId } : {}) };
  if (query.user_id) where.userId = query.user_id;
  return prisma.walletLedger.findMany({
    where,
    include: { user: true },
    orderBy: { createdAt: "desc" },
    take: Math.min(Number(query.limit || 100), 200),
  });
}

// Reconciliation: compare the deposit/withdraw TRANSACTION totals against the
// WALLET LEDGER movements for the same period, so an operator can spot a
// mismatch (e.g. an approved deposit that never credited the wallet). Range is
// [from, to) — defaults to the last 30 days.
async function reconciliation(query = {}, siteId = null) {
  const siteWhere = siteId ? { siteId } : {};
  const to = query.to ? new Date(query.to) : new Date();
  const from = query.from ? new Date(query.from) : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const period = { gte: from, lt: to };

  const [approvedDeposits, paidWithdrawals, depositLedgers, withdrawLedgers] = await Promise.all([
    prisma.depositTransaction.findMany({
      where: { ...siteWhere, status: { in: ["approved", "auto_approved", "success", "completed"] }, createdAt: period },
      select: { amount: true },
    }),
    prisma.withdrawTransaction.findMany({
      where: { ...siteWhere, status: { in: ["approved", "paid"] }, createdAt: period },
      select: { amount: true },
    }),
    prisma.walletLedger.findMany({
      where: { ...siteWhere, type: "deposit", createdAt: period },
      select: { amount: true },
    }),
    prisma.walletLedger.findMany({
      where: { ...siteWhere, type: "withdraw", createdAt: period },
      select: { amount: true },
    }),
  ]);

  const depTx = sumDecimals(approvedDeposits);
  const depLedger = sumDecimals(depositLedgers);
  const wdTx = sumDecimals(paidWithdrawals);
  const wdLedger = sumDecimals(withdrawLedgers);
  const depDiff = depTx.minus(depLedger);
  const wdDiff = wdTx.minus(wdLedger);

  return {
    from: from.toISOString(),
    to: to.toISOString(),
    deposit: {
      transactionTotal: depTx.toFixed(2),
      ledgerTotal: depLedger.toFixed(2),
      difference: depDiff.toFixed(2),
      matched: depDiff.abs().lte(toDecimal("0.01")),
      txCount: approvedDeposits.length,
    },
    withdraw: {
      transactionTotal: wdTx.toFixed(2),
      ledgerTotal: wdLedger.toFixed(2),
      difference: wdDiff.toFixed(2),
      matched: wdDiff.abs().lte(toDecimal("0.01")),
      txCount: paidWithdrawals.length,
    },
  };
}

module.exports = {
  summary,
  deposits,
  withdrawals,
  walletLedger,
  reconciliation,
};
