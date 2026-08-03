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

// Local YYYY-MM-DD key (site operator reads in local time, not UTC).
function dayKey(d) {
  const dt = new Date(d);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const day = String(dt.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

// Percentage change today-vs-yesterday. Returns a rounded number (1dp) or null
// when yesterday was 0 (avoid divide-by-zero / misleading ∞).
function pctChange(today, prev) {
  const t = Number(today) || 0;
  const p = Number(prev) || 0;
  if (p === 0) return t === 0 ? 0 : null;
  return Math.round(((t - p) / p) * 1000) / 10;
}

// Report overview: a per-day timeseries (deposit/withdraw/bonus/profit) for the
// dashboard chart, headline totals for the selected period, and the same
// totals for the PREVIOUS equal period so the UI can show ▲▼ % deltas. Also
// returns house game profit split by vendor (from the wallet ledger notes).
// Range defaults to the last 7 days. days = number of days back from now.
async function overview(query = {}, siteId = null) {
  const siteWhere = siteId ? { siteId } : {};
  const days = Math.min(Math.max(Number(query.days || 7), 1), 90);
  const now = new Date();
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1); // tomorrow 00:00 local
  const start = new Date(end.getTime() - days * 24 * 60 * 60 * 1000);
  const prevStart = new Date(start.getTime() - days * 24 * 60 * 60 * 1000);

  const APPROVED_DEP = ["approved", "auto_approved", "success", "completed"];
  const PAID_WD = ["approved", "paid"];
  const BONUS_TYPES = ["bonus", "promotion_bonus", "cashback", "commission"];

  const [deps, wds, bonuses, bets, prevDeps, prevWds, prevBonuses, prevBets] = await Promise.all([
    prisma.depositTransaction.findMany({ where: { ...siteWhere, status: { in: APPROVED_DEP }, createdAt: { gte: start, lt: end } }, select: { amount: true, createdAt: true } }),
    prisma.withdrawTransaction.findMany({ where: { ...siteWhere, status: { in: PAID_WD }, createdAt: { gte: start, lt: end } }, select: { amount: true, createdAt: true } }),
    prisma.walletLedger.findMany({ where: { ...siteWhere, type: { in: BONUS_TYPES }, createdAt: { gte: start, lt: end } }, select: { amount: true, createdAt: true } }),
    // GameBetHistoryMock uses `playedAt`, not `createdAt`.
    prisma.gameBetHistoryMock.findMany({ where: { ...siteWhere, playedAt: { gte: start, lt: end } }, select: { profitAmount: true, playedAt: true } }),
    prisma.depositTransaction.findMany({ where: { ...siteWhere, status: { in: APPROVED_DEP }, createdAt: { gte: prevStart, lt: start } }, select: { amount: true } }),
    prisma.withdrawTransaction.findMany({ where: { ...siteWhere, status: { in: PAID_WD }, createdAt: { gte: prevStart, lt: start } }, select: { amount: true } }),
    prisma.walletLedger.findMany({ where: { ...siteWhere, type: { in: BONUS_TYPES }, createdAt: { gte: prevStart, lt: start } }, select: { amount: true } }),
    prisma.gameBetHistoryMock.findMany({ where: { ...siteWhere, playedAt: { gte: prevStart, lt: start } }, select: { profitAmount: true } }),
  ]);

  // Seed one bucket per day so the chart has continuous x-axis (no gaps).
  const buckets = new Map();
  for (let i = 0; i < days; i++) {
    const d = new Date(start.getTime() + i * 24 * 60 * 60 * 1000);
    buckets.set(dayKey(d), { date: dayKey(d), deposit: toDecimal(0), withdraw: toDecimal(0), bonus: toDecimal(0), profit: toDecimal(0) });
  }
  const add = (rows, field, key, timeField = "createdAt") => {
    for (const r of rows) {
      const b = buckets.get(dayKey(r[timeField]));
      if (b) b[key] = b[key].plus(toDecimal(r[field] || 0));
    }
  };
  add(deps, "amount", "deposit");
  add(wds, "amount", "withdraw");
  add(bonuses, "amount", "bonus");
  add(bets, "profitAmount", "profit", "playedAt");

  const series = Array.from(buckets.values()).map((b) => ({
    date: b.date,
    deposit: Number(b.deposit.toFixed(2)),
    withdraw: Number(b.withdraw.toFixed(2)),
    bonus: Number(b.bonus.toFixed(2)),
    profit: Number(b.profit.toFixed(2)),
  }));

  const totDep = sumDecimals(deps), totWd = sumDecimals(wds), totBonus = sumDecimals(bonuses), totProfit = sumDecimals(bets, "profitAmount");
  const pDep = sumDecimals(prevDeps), pWd = sumDecimals(prevWds), pBonus = sumDecimals(prevBonuses), pProfit = sumDecimals(prevBets, "profitAmount");
  const houseProfit = totDep.minus(totWd); // cash house net (deposit in - withdraw out)
  const pHouseProfit = pDep.minus(pWd);

  return {
    days,
    from: start.toISOString(),
    to: end.toISOString(),
    series,
    totals: {
      deposit: Number(totDep.toFixed(2)),
      withdraw: Number(totWd.toFixed(2)),
      bonus: Number(totBonus.toFixed(2)),
      profit: Number(totProfit.toFixed(2)),
      houseProfit: Number(houseProfit.toFixed(2)),
    },
    deltas: {
      deposit: pctChange(totDep, pDep),
      withdraw: pctChange(totWd, pWd),
      bonus: pctChange(totBonus, pBonus),
      profit: pctChange(totProfit, pProfit),
      houseProfit: pctChange(houseProfit, pHouseProfit),
    },
  };
}

// Retention / churn report. Buckets every member by how recently they logged
// in (active <=7d, at-risk 8-30d, dormant 31-90d, churned >90d, never = no
// login). Also computes a simple deposit-retention: of members who made their
// FIRST approved deposit >=1 day ago, how many made a SECOND — the repeat rate.
async function retention(query = {}, siteId = null) {
  const siteWhere = siteId ? { siteId } : {};
  const now = Date.now();
  const DAY = 24 * 60 * 60 * 1000;

  const [members, firstDeposits] = await Promise.all([
    prisma.user.findMany({ where: siteWhere, select: { id: true, lastLoginAt: true, createdAt: true } }),
    // Approved deposits per member (to derive repeat-deposit rate).
    prisma.depositTransaction.findMany({
      where: { ...siteWhere, status: { in: ["approved", "auto_approved", "success", "completed"] } },
      select: { userId: true, createdAt: true },
      orderBy: { createdAt: "asc" },
    }),
  ]);

  const buckets = { active: 0, atRisk: 0, dormant: 0, churned: 0, never: 0 };
  for (const m of members) {
    if (!m.lastLoginAt) { buckets.never += 1; continue; }
    const ageDays = (now - new Date(m.lastLoginAt).getTime()) / DAY;
    if (ageDays <= 7) buckets.active += 1;
    else if (ageDays <= 30) buckets.atRisk += 1;
    else if (ageDays <= 90) buckets.dormant += 1;
    else buckets.churned += 1;
  }
  const totalMembers = members.length;
  const loggedInMembers = totalMembers - buckets.never;
  const retentionRate = loggedInMembers > 0 ? Math.round((buckets.active / loggedInMembers) * 1000) / 10 : 0;
  const churnRate = loggedInMembers > 0 ? Math.round(((buckets.dormant + buckets.churned) / loggedInMembers) * 1000) / 10 : 0;

  // Repeat-deposit rate: count members by number of approved deposits.
  const depCountByUser = {};
  for (const d of firstDeposits) { depCountByUser[d.userId] = (depCountByUser[d.userId] || 0) + 1; }
  const depositorIds = Object.keys(depCountByUser);
  const depositors = depositorIds.length;
  const repeatDepositors = depositorIds.filter((id) => depCountByUser[id] >= 2).length;
  const oneTimeDepositors = depositors - repeatDepositors;
  const repeatRate = depositors > 0 ? Math.round((repeatDepositors / depositors) * 1000) / 10 : 0;

  return {
    totalMembers,
    buckets,
    retentionRate,   // % of ever-logged-in members active in last 7d
    churnRate,       // % dormant+churned of ever-logged-in
    deposit: {
      depositors,
      repeatDepositors,
      oneTimeDepositors,
      repeatRate,    // % of depositors who deposited >=2 times
    },
  };
}

// Top winners / losers by member net game result over a period. profitAmount
// in GameBetHistoryMock is the HOUSE profit per round (positive = house won =
// member lost). So a member's net LOSS = sum(profitAmount); a member's WIN =
// -sum(profitAmount). We return the biggest member-winners (house-losers) and
// biggest member-losers (house-winners) for risk monitoring. days = window.
async function topPlayers(query = {}, siteId = null) {
  const siteWhere = siteId ? { siteId } : {};
  const days = Math.min(Math.max(Number(query.days || 30), 1), 365);
  const limit = Math.min(Math.max(Number(query.limit || 10), 1), 50);
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  const bets = await prisma.gameBetHistoryMock.findMany({
    where: { ...siteWhere, playedAt: { gte: since } },
    select: { userId: true, betAmount: true, profitAmount: true },
    take: 20000,
  });

  const byUser = {};
  for (const b of bets) {
    const u = byUser[b.userId] || (byUser[b.userId] = { userId: b.userId, houseProfit: toDecimal(0), bet: toDecimal(0), rounds: 0 });
    u.houseProfit = u.houseProfit.plus(toDecimal(b.profitAmount || 0));
    u.bet = u.bet.plus(toDecimal(b.betAmount || 0));
    u.rounds += 1;
  }
  const userIds = Object.keys(byUser);
  const users = userIds.length
    ? await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, username: true, phone: true } })
    : [];
  const nameById = {};
  users.forEach((u) => { nameById[u.id] = u.username || u.phone || u.id; });

  const rows = userIds.map((id) => {
    const u = byUser[id];
    const houseProfit = Number(u.houseProfit.toFixed(2));
    return {
      userId: id,
      name: nameById[id] || id,
      memberNet: -houseProfit,        // + = member won, - = member lost
      houseProfit,                    // + = house won
      bet: Number(u.bet.toFixed(2)),
      rounds: u.rounds,
    };
  });

  const winners = rows.filter((r) => r.memberNet > 0).sort((a, b) => b.memberNet - a.memberNet).slice(0, limit);
  const losers = rows.filter((r) => r.memberNet < 0).sort((a, b) => a.memberNet - b.memberNet).slice(0, limit);

  return { days, playerCount: rows.length, winners, losers };
}

module.exports = {
  summary,
  deposits,
  withdrawals,
  walletLedger,
  reconciliation,
  overview,
  retention,
  topPlayers,
};
