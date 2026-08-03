const prisma = require("../config/prisma");
const { logAdminAction } = require("./adminLog.service");
const { cleanSearch, pagination } = require("../utils/query");
const { toDecimal } = require("../utils/money");

function publicUser(user) {
  if (!user) return null;
  // A social (Telegram) account is created without a real phone or bank account.
  // It must complete its profile (real phone + bank) before it can deposit.
  const isSocialPlaceholderPhone = String(user.phone || "").startsWith("tg:");
  const hasBank = Array.isArray(user.bankAccounts) && user.bankAccounts.length > 0;
  const needsProfile = isSocialPlaceholderPhone || (user.bankAccounts !== undefined && !hasBank);
  const meta = user.metadata && typeof user.metadata === "object" ? user.metadata : {};
  return {
    id: user.id,
    siteId: user.siteId,
    username: user.username,
    phone: isSocialPlaceholderPhone ? "" : user.phone,
    referralSource: user.referralSource,
    acceptBonus: user.acceptBonus,
    acceptTerms: user.acceptTerms,
    status: user.status,
    rank: user.rank,
    points: user.points,
    avatarUrl: typeof meta.avatarUrl === "string" ? meta.avatarUrl : "",
    needsProfile,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
    lastLoginAt: user.lastLoginAt,
    lastLogoutAt: user.lastLogoutAt,
  };
}

async function listMembers(query = {}, siteId = null) {
  const { skip, take } = pagination(query, { limit: 50, maxLimit: 100 });
  const search = cleanSearch(query.search);
  const where = { ...(siteId ? { siteId } : {}) };
  if (query.status) where.status = String(query.status);
  if (search) {
    where.OR = [
      { username: { contains: search, mode: "insensitive" } },
      { phone: { contains: search, mode: "insensitive" } },
      // also match a linked email (google/line) or Telegram id (providerSubject)
      { authIdentities: { some: { providerEmail: { contains: search, mode: "insensitive" } } } },
      { authIdentities: { some: { providerSubject: { contains: search } } } },
    ];
  }
  const members = await prisma.user.findMany({
    where,
    orderBy: { createdAt: "desc" },
    skip,
    take,
    include: {
      walletAccount: true,
      bankAccounts: true,
      authIdentities: { select: { provider: true, providerEmail: true, providerSubject: true } },
    },
  });
  // Flatten linked identities into per-row email + telegramId (for admin display/search).
  for (const m of members) {
    const ids = Array.isArray(m.authIdentities) ? m.authIdentities : [];
    const tg = ids.find((i) => i.provider === "telegram");
    const mail = ids.find((i) => i.providerEmail);
    m.email = mail ? mail.providerEmail : "";
    m.telegramId = tg ? tg.providerSubject : "";
  }

  // Attach "online 7 วันล่าสุด" activity to each member (demowebs-style). We
  // DON'T track per-day logins in a separate table; instead we derive the days a
  // member was ACTIVE from their wallet-ledger movements (deposit/withdraw/play/
  // bonus all write a ledger row) over the last 7 days. ONE grouped query for the
  // whole page (no N+1). activeDays7 = array of "YYYY-MM-DD" the member was active.
  try {
    const ids = members.map((m) => m.id).filter(Boolean);
    if (ids.length) {
      const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
      const ledgers = await prisma.walletLedger.findMany({
        where: { siteId: members[0].siteId, userId: { in: ids }, createdAt: { gte: since } },
        select: { userId: true, createdAt: true },
        take: 20000,
      });
      const byUser = new Map();
      for (const l of ledgers) {
        const day = new Date(l.createdAt).toISOString().slice(0, 10);
        let set = byUser.get(l.userId);
        if (!set) { set = new Set(); byUser.set(l.userId, set); }
        set.add(day);
      }
      for (const m of members) {
        const set = byUser.get(m.id);
        m.activeDays7 = set ? Array.from(set).sort() : [];
      }
    }
  } catch (_e) {
    for (const m of members) m.activeDays7 = m.activeDays7 || [];
  }
  return members;
}

async function getMember(id, siteId = null) {
  const member = await prisma.user.findFirst({
    where: { id, ...(siteId ? { siteId } : {}) },
    include: {
      walletAccount: true,
      bankAccounts: true,
      deposits: { orderBy: { createdAt: "desc" }, take: 20 },
      withdrawals: { orderBy: { createdAt: "desc" }, take: 20 },
      authIdentities: { select: { provider: true, providerEmail: true, providerSubject: true } },
    },
  });
  if (!member) {
    const error = new Error("Member not found");
    error.statusCode = 404;
    throw error;
  }
  // Flatten to email + telegramId for the admin detail card.
  const ids = Array.isArray(member.authIdentities) ? member.authIdentities : [];
  const tg = ids.find((i) => i.provider === "telegram");
  const mail = ids.find((i) => i.providerEmail);
  member.email = mail ? mail.providerEmail : "";
  member.telegramId = tg ? tg.providerSubject : "";
  return member;
}

function remainingString(requiredAmount, currentAmount) {
  const remaining = toDecimal(requiredAmount || "0.00").minus(toDecimal(currentAmount || "0.00"));
  return (remaining.lt(0) ? toDecimal("0.00") : remaining).toFixed(2);
}

function promotionLabel(promotion) {
  if (!promotion) return null;
  return promotion.title || promotion.id || null;
}

function publicGameBet(row) {
  return {
    id: row.id,
    provider: row.provider,
    gameCode: row.gameCode,
    roundId: row.roundId,
    betAmount: row.betAmount,
    winAmount: row.winAmount,
    profitAmount: row.profitAmount,
    playedAt: row.playedAt,
    source: "game_bet_history_mock",
    mockSource: true,
  };
}

function publicGameSession(row) {
  const game = row.game || null;
  return {
    id: row.id,
    eventType: "game_session",
    provider: row.provider,
    gameCode: row.gameCode,
    gameName: game ? game.name : null,
    gameCategory: game ? game.category : null,
    status: row.status,
    amount: null,
    referenceId: row.id,
    createdAt: row.createdAt,
  };
}

function publicGameTransfer(row) {
  return {
    id: row.id,
    eventType: `game_transfer_${row.type}`,
    provider: row.provider,
    gameCode: null,
    gameName: null,
    status: row.status,
    amount: row.amount,
    referenceId: row.transactionId,
    walletLedgerId: row.walletLedgerId,
    createdAt: row.createdAt,
  };
}

function publicPointLedger(row) {
  return {
    id: row.id,
    eventType: "point_ledger",
    provider: null,
    gameCode: null,
    gameName: row.reason,
    status: "recorded",
    amount: row.amount,
    before: row.before,
    after: row.after,
    referenceType: row.referenceType,
    referenceId: row.referenceId,
    createdAt: row.createdAt,
  };
}

function sortNewestRows(rows) {
  return rows.sort((left, right) => {
    const leftTime = new Date(left.createdAt || left.playedAt || 0).getTime();
    const rightTime = new Date(right.createdAt || right.playedAt || 0).getTime();
    return rightTime - leftTime;
  });
}

function publicPromotionDeposit(row) {
  return {
    id: row.id,
    eventType: "promotion_deposit",
    transactionId: row.transactionId,
    promotionId: row.promotionId,
    promotionTitle: promotionLabel(row.promotion),
    amount: row.amount,
    status: row.status,
    channel: row.channel,
    createdAt: row.createdAt,
    approvedAt: row.approvedAt,
  };
}

function publicPromotionClaim(row) {
  return {
    id: row.id,
    eventType: "promotion_claim",
    promotionId: row.promotionId,
    promotionTitle: promotionLabel(row.promotion),
    amount: row.bonusAmount,
    status: row.status,
    createdAt: row.createdAt,
  };
}

function publicTurnoverRequirement(row) {
  return {
    id: row.id,
    promotionId: row.promotionId,
    promotionClaimId: row.promotionClaimId,
    promotionTitle: promotionLabel(row.promotion),
    requiredAmount: row.requiredAmount,
    currentAmount: row.currentAmount,
    remainingAmount: remainingString(row.requiredAmount, row.currentAmount),
    status: row.status,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

async function getMemberHistory(id, query = {}, siteId = null) {
  const { take } = pagination(query, { limit: 50, maxLimit: 100 });
  const member = await prisma.user.findFirst({
    where: { id, ...(siteId ? { siteId } : {}) },
    select: {
      id: true,
      siteId: true,
      username: true,
      phone: true,
      referralSource: true,
      acceptBonus: true,
      acceptTerms: true,
      status: true,
      rank: true,
      points: true,
      createdAt: true,
      updatedAt: true,
      lastLoginAt: true,
      lastLogoutAt: true,
    },
  });
  if (!member) {
    const error = new Error("Member not found");
    error.statusCode = 404;
    throw error;
  }

  const memberWhere = { siteId: member.siteId, userId: member.id };
  const [
    deposits,
    withdrawals,
    promotionDeposits,
    promotionClaims,
    turnoverRequirements,
    gameSessions,
    gameTransfers,
    pointLedgers,
    playRows,
    walletLedgers,
  ] = await Promise.all([
    prisma.depositTransaction.findMany({
      where: memberWhere,
      orderBy: { createdAt: "desc" },
      take,
      select: {
        id: true,
        transactionId: true,
        amount: true,
        channel: true,
        promotionId: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        approvedAt: true,
        promotion: { select: { id: true, title: true, type: true } },
      },
    }),
    prisma.withdrawTransaction.findMany({
      where: memberWhere,
      orderBy: { createdAt: "desc" },
      take,
      select: {
        id: true,
        transactionId: true,
        amount: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        approvedAt: true,
        paidAt: true,
      },
    }),
    prisma.depositTransaction.findMany({
      where: { ...memberWhere, promotionId: { not: null } },
      orderBy: { createdAt: "desc" },
      take,
      select: {
        id: true,
        transactionId: true,
        amount: true,
        channel: true,
        promotionId: true,
        status: true,
        createdAt: true,
        approvedAt: true,
        promotion: { select: { id: true, title: true, type: true } },
      },
    }),
    prisma.promotionClaim.findMany({
      where: memberWhere,
      orderBy: { createdAt: "desc" },
      take,
      select: {
        id: true,
        promotionId: true,
        bonusAmount: true,
        status: true,
        createdAt: true,
        promotion: { select: { id: true, title: true, type: true } },
      },
    }),
    prisma.turnoverRequirement.findMany({
      where: memberWhere,
      orderBy: { createdAt: "desc" },
      take,
      select: {
        id: true,
        promotionId: true,
        promotionClaimId: true,
        requiredAmount: true,
        currentAmount: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        promotion: { select: { id: true, title: true, type: true } },
      },
    }),
    prisma.gameSession.findMany({
      where: memberWhere,
      orderBy: { createdAt: "desc" },
      take,
      select: {
        id: true,
        provider: true,
        gameCode: true,
        status: true,
        createdAt: true,
        game: { select: { name: true, category: true } },
      },
    }),
    prisma.gameTransfer.findMany({
      where: memberWhere,
      orderBy: { createdAt: "desc" },
      take,
      select: {
        id: true,
        transactionId: true,
        provider: true,
        type: true,
        amount: true,
        walletLedgerId: true,
        status: true,
        createdAt: true,
      },
    }),
    prisma.pointLedger.findMany({
      where: memberWhere,
      orderBy: { createdAt: "desc" },
      take,
      select: {
        id: true,
        before: true,
        amount: true,
        after: true,
        reason: true,
        referenceType: true,
        referenceId: true,
        createdAt: true,
      },
    }),
    prisma.gameBetHistoryMock.findMany({
      where: memberWhere,
      orderBy: { playedAt: "desc" },
      take,
      select: {
        id: true,
        provider: true,
        gameCode: true,
        betAmount: true,
        winAmount: true,
        profitAmount: true,
        roundId: true,
        playedAt: true,
      },
    }),
    // The wallet ledger is the money "trail": every movement with the exact
    // balance BEFORE and AFTER, so an operator can trace where credit went
    // (deposit -> เข้าเกม game_debit -> ออกจากเกม game_credit -> ถอน ...).
    prisma.walletLedger.findMany({
      where: memberWhere,
      orderBy: { createdAt: "desc" },
      take,
      select: {
        id: true,
        transactionId: true,
        type: true,
        amount: true,
        balanceBefore: true,
        balanceAfter: true,
        referenceType: true,
        referenceId: true,
        note: true,
        createdAt: true,
      },
    }),
  ]);

  const usageRows = sortNewestRows([
    ...gameSessions.map(publicGameSession),
    ...gameTransfers.map(publicGameTransfer),
    ...pointLedgers.map(publicPointLedger),
  ]).slice(0, take);
  const prePromotionRows = sortNewestRows([
    ...promotionDeposits.map(publicPromotionDeposit),
    ...promotionClaims.map(publicPromotionClaim),
  ]).slice(0, take);

  // Lifetime totals (aggregate over the WHOLE table, not just the last N rows)
  // so the operator sees true ยอดฝากตลอดชีพ / ยอดถอนตลอดชีพ / กำไร like demowebs.
  // Only approved/paid money counts. Commission/Cashback/referral are summed too.
  const approvedDepositStatuses = ["approved", "auto_approved", "success", "completed"];
  const paidWithdrawStatuses = ["approved", "paid", "success", "completed"];
  const [depAgg, wdAgg, commAgg, rebAgg, refAgg] = await Promise.all([
    prisma.depositTransaction.aggregate({
      where: { ...memberWhere, status: { in: approvedDepositStatuses } },
      _sum: { amount: true },
    }),
    prisma.withdrawTransaction.aggregate({
      where: { ...memberWhere, status: { in: paidWithdrawStatuses } },
      _sum: { amount: true },
    }),
    prisma.commissionClaim.aggregate({ where: memberWhere, _sum: { commissionAmount: true } }),
    prisma.rebateClaim.aggregate({ where: memberWhere, _sum: { rebateAmount: true } }),
    prisma.referral.aggregate({ where: { siteId: member.siteId, referrerId: member.id }, _sum: { bonusAmount: true } }),
  ]);
  const lifeDeposit = Number((depAgg._sum && depAgg._sum.amount) || 0);
  const lifeWithdraw = Number((wdAgg._sum && wdAgg._sum.amount) || 0);
  const lifetimeTotals = {
    deposit: lifeDeposit,
    withdraw: lifeWithdraw,
    profit: lifeDeposit - lifeWithdraw, // house profit = ฝาก - ถอน (บวก = เว็บได้)
    commission: Number((commAgg._sum && commAgg._sum.commissionAmount) || 0),
    cashback: Number((rebAgg._sum && rebAgg._sum.rebateAmount) || 0),
    referralEarned: Number((refAgg._sum && refAgg._sum.bonusAmount) || 0),
  };

  // Top games (most-played) + a day-of-week x hour play heatmap, like demowebs'
  // "ลูกค้าเล่นเกม (10 เกมล่าสุด)" + "ช่วงเวลาเล่นเกม". Both from GameBetHistoryMock
  // over the last 90 days (cap rows so it stays light). Best-effort; on any error
  // returns empty so the member detail never breaks.
  let topGames = [];
  const gameHourHeatmap = { days: Array.from({ length: 7 }, () => new Array(24).fill(0)), max: 0, total: 0 };
  try {
    const since90 = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
    const betsForHeat = await prisma.gameBetHistoryMock.findMany({
      where: { ...memberWhere, playedAt: { gte: since90 } },
      select: { gameCode: true, provider: true, playedAt: true },
      take: 5000,
    });
    const gameCount = new Map();
    for (const b of betsForHeat) {
      const key = (b.provider || "") + "::" + (b.gameCode || "");
      const g = gameCount.get(key) || { provider: b.provider || "-", gameCode: b.gameCode || "-", count: 0 };
      g.count += 1;
      gameCount.set(key, g);
      const d = new Date(b.playedAt);
      const dow = d.getDay(); // 0=Sun..6=Sat
      const hour = d.getHours();
      if (dow >= 0 && dow < 7 && hour >= 0 && hour < 24) {
        gameHourHeatmap.days[dow][hour] += 1;
        gameHourHeatmap.total += 1;
        if (gameHourHeatmap.days[dow][hour] > gameHourHeatmap.max) gameHourHeatmap.max = gameHourHeatmap.days[dow][hour];
      }
    }
    topGames = Array.from(gameCount.values()).sort((a, b) => b.count - a.count).slice(0, 10);
  } catch (_e) { /* best-effort: leave topGames empty + zero heatmap */ }

  return {
    member: publicUser(member),
    deposits,
    withdrawals,
    playRows: playRows.map(publicGameBet),
    prePromotionRows,
    referral: {
      source: member.referralSource || null,
      rows: [],
      note: "Full referral tree is not modeled yet; only referralSource is available.",
    },
    usageRows,
    debtRows: turnoverRequirements.map(publicTurnoverRequirement),
    // Money trail: full wallet ledger (before/after balances) + game transfers
    // (credit moving in/out of the game provider). Lets an operator trace where
    // a member's credit went, step by step.
    walletLedgerRows: walletLedgers,
    gameTransferRows: gameTransfers.map(publicGameTransfer),
    lifetimeTotals,
    topGames,
    gameHourHeatmap,
    sources: {
      readOnly: true,
      noWriteActions: true,
      noLiveProviderCalls: true,
      playRows: "game_bet_history_mock local table",
      wheelRows: "existing guarded wheel history endpoints",
      walletLedgerRows: "wallet_ledgers table (before/after balances)",
      gameTransferRows: "game_transfers table (into/out of game provider)",
    },
    totals: {
      deposits: deposits.length,
      withdrawals: withdrawals.length,
      playRows: playRows.length,
      prePromotionRows: prePromotionRows.length,
      usageRows: usageRows.length,
      debtRows: turnoverRequirements.length,
      walletLedgerRows: walletLedgers.length,
      gameTransferRows: gameTransfers.length,
      referralRows: 0,
    },
  };
}

async function setBlocked({ id, blocked, reason, admin, req, siteId = null }) {
  const trimmedReason = String(reason || "").trim();
  return prisma.$transaction(async (tx) => {
    const before = await tx.user.findFirst({ where: { id, ...(siteId ? { siteId } : {}) } });
    if (!before) {
      const error = new Error("Member not found");
      error.statusCode = 404;
      throw error;
    }

    // Keep the last block reason on the user record so it can be shown on the
    // member card, alongside recording it in the audit trail metadata.
    const baseMeta = (before.metadata && typeof before.metadata === "object" && !Array.isArray(before.metadata)) ? before.metadata : {};
    const nextMeta = {
      ...baseMeta,
      blockReason: blocked ? trimmedReason : (baseMeta.blockReason || null),
      unblockReason: blocked ? (baseMeta.unblockReason || null) : trimmedReason,
      statusChangedAt: new Date().toISOString(),
    };

    const after = await tx.user.update({
      where: { id },
      data: { status: blocked ? "blocked" : "active", metadata: nextMeta },
    });

    await logAdminAction({
      tx,
      admin,
      action: blocked ? "user.block" : "user.unblock",
      targetType: "user",
      targetId: id,
      before,
      after,
      metadata: { reason: trimmedReason },
      req,
      siteId: before.siteId,
    });

    return after;
  });
}

// Soft delete: mark the member status "deleted" (+ record the reason) so the
// account disappears from active lists but its financial history is preserved.
// A hard delete would orphan ledger/deposit/withdraw records, so we never do it.
async function deleteMember({ id, reason, admin, req, siteId = null }) {
  const trimmedReason = String(reason || "").trim();
  return prisma.$transaction(async (tx) => {
    const before = await tx.user.findFirst({ where: { id, ...(siteId ? { siteId } : {}) } });
    if (!before) {
      const error = new Error("Member not found");
      error.statusCode = 404;
      throw error;
    }
    if (before.status === "deleted") {
      const error = new Error("Member already deleted");
      error.statusCode = 400;
      throw error;
    }

    const baseMeta = (before.metadata && typeof before.metadata === "object" && !Array.isArray(before.metadata)) ? before.metadata : {};
    const nextMeta = {
      ...baseMeta,
      deleteReason: trimmedReason,
      deletedAt: new Date().toISOString(),
    };

    const after = await tx.user.update({
      where: { id },
      data: { status: "deleted", metadata: nextMeta },
    });

    await logAdminAction({
      tx,
      admin,
      action: "user.delete",
      targetType: "user",
      targetId: id,
      before,
      after,
      metadata: { reason: trimmedReason },
      req,
      siteId: before.siteId,
    });

    return { id, status: "deleted", deleted: true, reason: trimmedReason };
  });
}

module.exports = {
  publicUser,
  listMembers,
  getMember,
  getMemberHistory,
  setBlocked,
  deleteMember,
};
