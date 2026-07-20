"use strict";

const prisma = require("../config/prisma");
const activityConfig = require("./activityConfig.service");

// VIP tier ranking (matches the blueprint backoffice tier settings).
// A member's tier is the highest tier whose deposit/play thresholds are all
// satisfied by the member's lifetime totals. Tiers and thresholds are
// admin-configurable via ActivityConfig "ranking".

const FALLBACK_TIERS = [
  { id: 1, name: "Supreme", deposit: 1000000, play: 5000000, loss: 0 },
  { id: 2, name: "Diamond", deposit: 500000, play: 2500000, loss: 0 },
  { id: 3, name: "Platinum", deposit: 100000, play: 750000, loss: 0 },
  { id: 4, name: "Gold", deposit: 10000, play: 150000, loss: 5000 },
  { id: 5, name: "Silver", deposit: 5000, play: 80000, loss: 3000 },
  { id: 6, name: "Bronze", deposit: 1000, play: 0, loss: 1000 },
  { id: 7, name: "Starter", deposit: 300, play: 0, loss: 0 },
];

async function getTiers(siteId) {
  try {
    const cfg = await activityConfig.get(siteId, "ranking");
    const tiers = cfg && cfg.value && Array.isArray(cfg.value.tiers) ? cfg.value.tiers : null;
    if (tiers && tiers.length) return tiers;
  } catch (_e) { /* fall through */ }
  return FALLBACK_TIERS;
}

// Lifetime totals for a member.
async function memberTotals(userId, siteId) {
  const depositAgg = await prisma.depositTransaction.aggregate({
    where: { userId, siteId, status: "approved" },
    _sum: { amount: true },
  });
  let play = 0;
  try {
    const betAgg = await prisma.gameBetHistoryMock.aggregate({
      where: { userId, siteId },
      _sum: { betAmount: true },
    });
    play = betAgg._sum.betAmount ? Number(betAgg._sum.betAmount) : 0;
  } catch (_e) { play = 0; }

  const deposit = depositAgg._sum.amount ? Number(depositAgg._sum.amount) : 0;
  return { deposit, play, loss: 0 };
}

function resolveTier(totals, tiers) {
  const sorted = [...tiers].sort((a, b) => (Number(b.deposit) || 0) - (Number(a.deposit) || 0));
  for (const tier of sorted) {
    const okDeposit = totals.deposit >= (Number(tier.deposit) || 0);
    const okPlay = !Number(tier.play) || totals.play >= Number(tier.play);
    if (okDeposit && okPlay) return tier;
  }
  return sorted[sorted.length - 1] || null;
}

async function getMemberRanking(userId, siteId) {
  const tiers = await getTiers(siteId);
  const totals = await memberTotals(userId, siteId);
  const current = resolveTier(totals, tiers);

  const sortedAsc = [...tiers].sort((a, b) => (Number(a.deposit) || 0) - (Number(b.deposit) || 0));
  const currentIndex = sortedAsc.findIndex((t) => t.id === (current && current.id));
  const next = currentIndex >= 0 && currentIndex < sortedAsc.length - 1 ? sortedAsc[currentIndex + 1] : null;

  const depositTarget = next ? Number(next.deposit) : (current ? Number(current.deposit) : 0);
  const depositProgress = depositTarget > 0 ? Math.min(100, Math.round((totals.deposit / depositTarget) * 100)) : 100;

  return {
    tiers: [...sortedAsc].reverse(), // highest first for display
    totals,
    currentTier: current ? { id: current.id, name: current.name } : null,
    nextTier: next ? { id: next.id, name: next.name, depositTarget: Number(next.deposit) } : null,
    progress: {
      deposit: { current: totals.deposit, target: depositTarget, percent: depositProgress },
      play: { current: totals.play, target: next ? Number(next.play) : (current ? Number(current.play) : 0) },
    },
  };
}

module.exports = { getMemberRanking, getTiers };
