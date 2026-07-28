"use strict";

const prisma = require("../config/prisma");
const activityConfig = require("./activityConfig.service");
const rankingActivity = require("./rankingActivity.service");

// PG77 "power" ranking. A member's tier is driven by a combined POWER score
// blending three inputs by admin weight:
//   power = deposit*w.deposit + play*w.play + activity*w.activity
// Each tier has a `power` threshold; the member sits at the highest tier whose
// power target is reached. Legacy "deposit" mode (highest tier whose
// deposit/play thresholds are met) is still supported via config.mode.
// All tiers, weights, activity points and mode are admin-editable via
// ActivityConfig "ranking".

const FALLBACK_TIERS = [
  { id: 1, name: "Supreme", deposit: 1000000, play: 5000000, loss: 0, power: 1200000 },
  { id: 2, name: "Diamond", deposit: 500000, play: 2500000, loss: 0, power: 700000 },
  { id: 3, name: "Platinum", deposit: 100000, play: 750000, loss: 0, power: 250000 },
  { id: 4, name: "Gold", deposit: 10000, play: 150000, loss: 5000, power: 50000 },
  { id: 5, name: "Silver", deposit: 5000, play: 80000, loss: 3000, power: 20000 },
  { id: 6, name: "Bronze", deposit: 1000, play: 0, loss: 1000, power: 3000 },
  { id: 7, name: "Starter", deposit: 300, play: 0, loss: 0, power: 0 },
];

const DEFAULT_WEIGHTS = { deposit: 1, play: 0.2, activity: 5 };

// Read the full ranking config (mode, weights, tiers).
async function getConfig(siteId) {
  try {
    const cfg = await activityConfig.get(siteId, "ranking");
    const value = cfg && cfg.value && typeof cfg.value === "object" ? cfg.value : {};
    const tiers = Array.isArray(value.tiers) && value.tiers.length ? value.tiers : FALLBACK_TIERS;
    const weights = value.weights && typeof value.weights === "object"
      ? { ...DEFAULT_WEIGHTS, ...value.weights }
      : { ...DEFAULT_WEIGHTS };
    const mode = value.mode === "deposit" ? "deposit" : "power";
    return { mode, weights, tiers };
  } catch (_e) {
    return { mode: "power", weights: { ...DEFAULT_WEIGHTS }, tiers: FALLBACK_TIERS };
  }
}

async function getTiers(siteId) {
  const cfg = await getConfig(siteId);
  return cfg.tiers;
}

// Lifetime totals for a member: deposit, play (turnover) and activity points.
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

  const activity = await rankingActivity.totalPoints(siteId, userId);
  const deposit = depositAgg._sum.amount ? Number(depositAgg._sum.amount) : 0;
  return { deposit, play, activity, loss: 0 };
}

// Combined power score from the three inputs, by weight.
function powerOf(totals, weights) {
  const w = weights || DEFAULT_WEIGHTS;
  return (Number(totals.deposit) || 0) * (Number(w.deposit) || 0)
    + (Number(totals.play) || 0) * (Number(w.play) || 0)
    + (Number(totals.activity) || 0) * (Number(w.activity) || 0);
}

// The tier threshold used to rank, depending on mode.
function tierPower(tier, weights) {
  // In power mode, prefer an explicit tier.power; if absent, derive a
  // reasonable threshold from the tier's deposit baseline so old configs still
  // rank sensibly.
  if (tier.power != null) return Number(tier.power) || 0;
  return (Number(tier.deposit) || 0) * (Number((weights || DEFAULT_WEIGHTS).deposit) || 1);
}

function resolveTierPower(power, tiers, weights) {
  const sorted = [...tiers].sort((a, b) => tierPower(b, weights) - tierPower(a, weights));
  for (const tier of sorted) {
    if (power >= tierPower(tier, weights)) return tier;
  }
  return sorted[sorted.length - 1] || null;
}

function resolveTierDeposit(totals, tiers) {
  const sorted = [...tiers].sort((a, b) => (Number(b.deposit) || 0) - (Number(a.deposit) || 0));
  for (const tier of sorted) {
    const okDeposit = totals.deposit >= (Number(tier.deposit) || 0);
    const okPlay = !Number(tier.play) || totals.play >= Number(tier.play);
    if (okDeposit && okPlay) return tier;
  }
  return sorted[sorted.length - 1] || null;
}

async function getMemberRanking(userId, siteId) {
  const { mode, weights, tiers } = await getConfig(siteId);
  const totals = await memberTotals(userId, siteId);
  const power = powerOf(totals, weights);

  const usePower = mode === "power";
  const current = usePower
    ? resolveTierPower(power, tiers, weights)
    : resolveTierDeposit(totals, tiers);

  // Ascending order for display / progress (lowest tier first).
  const sortedAsc = usePower
    ? [...tiers].sort((a, b) => tierPower(a, weights) - tierPower(b, weights))
    : [...tiers].sort((a, b) => (Number(a.deposit) || 0) - (Number(b.deposit) || 0));

  const currentIndex = sortedAsc.findIndex((t) => t.id === (current && current.id));
  const next = currentIndex >= 0 && currentIndex < sortedAsc.length - 1 ? sortedAsc[currentIndex + 1] : null;

  // Progress toward the next tier. In power mode the primary bar is the power
  // score; we also surface deposit progress for the legacy UI fields.
  const powerTarget = next ? tierPower(next, weights) : (current ? tierPower(current, weights) : 0);
  const powerPercent = powerTarget > 0 ? Math.min(100, Math.round((power / powerTarget) * 100)) : 100;

  const depositTarget = next ? Number(next.deposit) : (current ? Number(current.deposit) : 0);
  const depositPercent = usePower
    ? powerPercent // in power mode, the hero XP bar should reflect power
    : (depositTarget > 0 ? Math.min(100, Math.round((totals.deposit / depositTarget) * 100)) : 100);

  return {
    mode,
    weights,
    tiers: [...sortedAsc].reverse(), // highest first for display
    totals,
    power: { current: Math.round(power), target: Math.round(powerTarget), percent: powerPercent },
    currentTier: current ? { id: current.id, name: current.name } : null,
    nextTier: next
      ? { id: next.id, name: next.name, depositTarget: Number(next.deposit), powerTarget: Math.round(powerTarget) }
      : null,
    progress: {
      // `deposit` kept as the hero XP bar for backward-compat with the member
      // UI; in power mode its current/target mirror the power score.
      deposit: usePower
        ? { current: Math.round(power), target: Math.round(powerTarget), percent: powerPercent }
        : { current: totals.deposit, target: depositTarget, percent: depositPercent },
      play: { current: totals.play, target: next ? Number(next.play) : (current ? Number(current.play) : 0) },
      activity: { current: totals.activity, target: 0, percent: 0 },
    },
  };
}

module.exports = { getMemberRanking, getTiers, getConfig, memberTotals, powerOf };
