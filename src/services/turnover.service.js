"use strict";

/**
 * turnover.service.js
 * -------------------
 * Central logic for wagering (turnover) requirements tied to promotions.
 *
 * When a member claims a promotion, promotion.service creates a
 * TurnoverRequirement row (requiredAmount = base * multiplier, currentAmount 0).
 *
 * As the member plays real games, addTurnover() accumulates their real bet
 * volume into the active requirement(s). Once currentAmount >= requiredAmount
 * the requirement is marked "completed".
 *
 * Before a withdrawal is allowed, assertWithdrawAllowed() blocks members who
 * still have an active (unmet) turnover requirement — matching the operator
 * rule "เล่นครบ 20 เท่า ถึงจะถอนได้".
 */

const prisma = require("../config/prisma");
const { toDecimal } = require("../utils/money");

/**
 * Summarize a member's turnover progress for the member portal.
 * Returns { hasActive, requiredTotal, currentTotal, remaining, requirements[] }.
 */
async function turnoverSummary(userId, siteId) {
  const rows = await prisma.turnoverRequirement.findMany({
    where: { userId, siteId },
    orderBy: { createdAt: "desc" },
    include: { promotion: { select: { title: true } } },
  });

  let requiredTotal = toDecimal("0.00");
  let currentTotal = toDecimal("0.00");
  const requirements = rows.map((row) => {
    const required = toDecimal(row.requiredAmount);
    const current = toDecimal(row.currentAmount);
    if (row.status === "active") {
      requiredTotal = requiredTotal.plus(required);
      currentTotal = currentTotal.plus(current);
    }
    const remaining = required.minus(current);
    return {
      id: row.id,
      promotionId: row.promotionId,
      promotionTitle: row.promotion ? row.promotion.title : null,
      status: row.status,
      requiredAmount: required.toFixed(2),
      currentAmount: current.toFixed(2),
      remaining: (remaining.gt(0) ? remaining : toDecimal("0.00")).toFixed(2),
    };
  });

  const remainingTotal = requiredTotal.minus(currentTotal);
  return {
    hasActive: rows.some((r) => r.status === "active"),
    requiredTotal: requiredTotal.toFixed(2),
    currentTotal: currentTotal.toFixed(2),
    remaining: (remainingTotal.gt(0) ? remainingTotal : toDecimal("0.00")).toFixed(2),
    requirements,
  };
}

/**
 * Throw a 400 if the member still has any active (unmet) turnover requirement.
 * Called from withdraw.service before creating a withdrawal.
 */
async function assertWithdrawAllowed(userId, siteId) {
  const active = await prisma.turnoverRequirement.findFirst({
    where: { userId, siteId, status: "active" },
    orderBy: { createdAt: "asc" },
  });
  if (!active) return;

  const remaining = toDecimal(active.requiredAmount).minus(toDecimal(active.currentAmount));
  if (remaining.gt(0)) {
    const error = new Error(
      `ยังทำเทิร์นไม่ครบ เหลืออีก ${remaining.toFixed(2)} บาท ก่อนจึงจะถอนได้`
    );
    error.statusCode = 400;
    error.code = "TURNOVER_NOT_MET";
    throw error;
  }
}

/**
 * Add real bet volume to a member's active turnover requirement(s).
 * Fills the oldest active requirement first; overflow spills into the next.
 * Marks a requirement "completed" once currentAmount >= requiredAmount.
 * Returns { applied, completedIds[] }.
 */
async function addTurnover(userId, siteId, betAmount, tx = prisma) {
  const amount = toDecimal(betAmount || "0.00");
  if (amount.lte(0)) return { applied: "0.00", completedIds: [] };

  const active = await tx.turnoverRequirement.findMany({
    where: { userId, siteId, status: "active" },
    orderBy: { createdAt: "asc" },
  });
  if (active.length === 0) return { applied: "0.00", completedIds: [] };

  let remainingToApply = amount;
  const completedIds = [];

  for (const req of active) {
    if (remainingToApply.lte(0)) break;
    const required = toDecimal(req.requiredAmount);
    const current = toDecimal(req.currentAmount);
    const need = required.minus(current);
    if (need.lte(0)) {
      await tx.turnoverRequirement.update({ where: { id: req.id }, data: { status: "completed" } });
      completedIds.push(req.id);
      continue;
    }
    const apply = remainingToApply.gte(need) ? need : remainingToApply;
    const newCurrent = current.plus(apply);
    const completed = newCurrent.gte(required);
    await tx.turnoverRequirement.update({
      where: { id: req.id },
      data: {
        currentAmount: newCurrent,
        status: completed ? "completed" : "active",
      },
    });
    if (completed) completedIds.push(req.id);
    remainingToApply = remainingToApply.minus(apply);
  }

  return { applied: amount.minus(remainingToApply).toFixed(2), completedIds };
}

/**
 * Is the member currently under a promotion "wallet regime"? True while any
 * turnover requirement is still active (unmet) OR completed-but-unsettled
 * (turnover met, winnings not yet withdrawn). While true, all game funding and
 * settlement flows through the bonus wallet and cash stays frozen.
 */
async function hasActivePromotion(userId, siteId, tx = prisma) {
  const row = await tx.turnoverRequirement.findFirst({
    where: { userId, siteId, status: { in: ["active", "completed"] } },
    select: { id: true },
  });
  return Boolean(row);
}

/**
 * Does the member still have an unmet (active) turnover requirement?
 * Used to decide a bust (bonus emptied before turnover met).
 */
async function hasUnmetTurnover(userId, siteId, tx = prisma) {
  const row = await tx.turnoverRequirement.findFirst({
    where: { userId, siteId, status: "active" },
    select: { id: true },
  });
  return Boolean(row);
}

/**
 * Withdraw context for a member: whether a promotion is in effect and, if so,
 * the most restrictive resolved withdraw cap (in baht, null = ไม่อั้น). Used by
 * withdraw.service to compute a promo cash-out payout = min(bonus, cap).
 */
async function getPromotionWithdrawState(userId, siteId, tx = prisma) {
  const rows = await tx.turnoverRequirement.findMany({
    where: { userId, siteId, status: { in: ["active", "completed"] } },
    select: { maxWithdrawCap: true },
  });
  if (rows.length === 0) return { inPromo: false, cap: null };
  let cap = null;
  for (const row of rows) {
    if (row.maxWithdrawCap == null) continue;
    const c = toDecimal(row.maxWithdrawCap);
    cap = cap === null || c.lt(cap) ? c : cap;
  }
  return { inPromo: true, cap };
}

/**
 * Terminate the current promotion: move every active/completed requirement to a
 * terminal status ("failed" on bust, "paid" on successful withdraw). Returns the
 * number of requirements settled.
 */
async function clearPromotion(userId, siteId, tx = prisma, status = "failed") {
  const result = await tx.turnoverRequirement.updateMany({
    where: { userId, siteId, status: { in: ["active", "completed"] } },
    data: { status },
  });
  return result.count;
}

module.exports = {
  turnoverSummary,
  assertWithdrawAllowed,
  addTurnover,
  hasActivePromotion,
  hasUnmetTurnover,
  clearPromotion,
  getPromotionWithdrawState,
};
