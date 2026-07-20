const prisma = require("../config/prisma");
const { toDecimal } = require("../utils/money");
const { createWalletMovement } = require("./wallet.service");

function duplicateClaimError() {
  const error = new Error("Promotion already claimed");
  error.statusCode = 409;
  return error;
}

function isPromotionClaimUniqueError(error) {
  if (!error || error.code !== "P2002") return false;
  const target = error.meta && error.meta.target;
  if (Array.isArray(target)) {
    return target.includes("userId") && target.includes("promotionId");
  }
  return String(target || "").includes("promotion_claims_userId_promotionId_key");
}

function calculateBonus(promotion) {
  const value = promotion.bonusValue ? toDecimal(promotion.bonusValue) : toDecimal("0.00");
  if (value.lte(0)) return toDecimal("0.00");
  if (promotion.bonusType === "fixed") return value;
  if (promotion.bonusType === "percent") {
    const minDeposit = promotion.minDeposit ? toDecimal(promotion.minDeposit) : toDecimal("100.00");
    return minDeposit.mul(value).div(100).toDecimalPlaces(2);
  }
  return toDecimal("0.00");
}

async function listPromotions(siteId) {
  const now = new Date();
  return prisma.promotion.findMany({
    where: {
      siteId,
      status: "active",
      OR: [{ startAt: null }, { startAt: { lte: now } }],
      AND: [{ OR: [{ endAt: null }, { endAt: { gte: now } }] }],
    },
    orderBy: { createdAt: "asc" },
  });
}

async function listAdminPromotionConfigs(siteId) {
  return prisma.promotion.findMany({
    where: { siteId },
    select: {
      id: true,
      title: true,
      type: true,
      minDeposit: true,
      maxDeposit: true,
      bonusType: true,
      bonusValue: true,
      turnoverMultiplier: true,
      maxWithdraw: true,
      status: true,
      startAt: true,
      endAt: true,
      createdAt: true,
      updatedAt: true,
    },
    orderBy: [{ status: "asc" }, { createdAt: "desc" }],
  });
}

async function claimPromotion(userId, siteId, promotionId) {
  try {
    return await prisma.$transaction(async (tx) => {
      const promotion = await tx.promotion.findFirst({ where: { id: promotionId, siteId } });
      if (!promotion || promotion.status !== "active") {
        const error = new Error("Promotion not found");
        error.statusCode = 404;
        throw error;
      }

      const existingClaim = await tx.promotionClaim.findFirst({
        where: { userId, promotionId },
        select: { id: true },
      });
      if (existingClaim) throw duplicateClaimError();

      const bonusAmount = calculateBonus(promotion);
      const claim = await tx.promotionClaim.create({
        data: {
          userId,
          siteId,
          promotionId,
          bonusAmount,
          status: "claimed",
        },
      });

      let walletMovement = null;
      if (bonusAmount.gt(0)) {
        walletMovement = await createWalletMovement({
          tx,
          userId,
          siteId,
          type: "promotion_bonus",
          amount: bonusAmount,
          referenceType: "promotion_claim",
          referenceId: claim.id,
          createdByType: "system",
          createdById: null,
          note: `Promotion claim: ${promotion.title}`,
        });
      }

      const base = promotion.minDeposit ? toDecimal(promotion.minDeposit) : bonusAmount;
      const requiredAmount = base.plus(bonusAmount).mul(toDecimal(promotion.turnoverMultiplier || "0.00"));
      const turnover = await tx.turnoverRequirement.create({
        data: {
          userId,
          siteId,
          promotionId,
          promotionClaimId: claim.id,
          requiredAmount,
          currentAmount: toDecimal("0.00"),
          status: requiredAmount.gt(0) ? "active" : "completed",
        },
      });

      return {
        promotion,
        claim,
        turnover,
        wallet: walletMovement ? walletMovement.wallet : null,
        ledger: walletMovement ? walletMovement.ledger : null,
      };
    });
  } catch (error) {
    if (isPromotionClaimUniqueError(error)) throw duplicateClaimError();
    throw error;
  }
}

// ---- Admin promotion CRUD (local/mock, guarded by permission + audit) ----

const PROMOTION_SELECT = {
  id: true, title: true, type: true, minDeposit: true, maxDeposit: true,
  bonusType: true, bonusValue: true, turnoverMultiplier: true, maxWithdraw: true,
  status: true, startAt: true, endAt: true, createdAt: true, updatedAt: true,
};

function nullableDecimal(value) {
  if (value === undefined || value === null || value === "") return null;
  return toDecimal(value);
}

function nullableDate(value) {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

function buildPromotionData(input) {
  const data = {
    title: input.title,
    type: input.type || "deposit",
    bonusType: input.bonusType || "percent",
    status: input.status || "active",
  };
  if (input.minDeposit !== undefined) data.minDeposit = nullableDecimal(input.minDeposit);
  if (input.maxDeposit !== undefined) data.maxDeposit = nullableDecimal(input.maxDeposit);
  if (input.bonusValue !== undefined) data.bonusValue = nullableDecimal(input.bonusValue);
  if (input.turnoverMultiplier !== undefined) data.turnoverMultiplier = toDecimal(input.turnoverMultiplier || "0.00");
  if (input.maxWithdraw !== undefined) data.maxWithdraw = nullableDecimal(input.maxWithdraw);
  if (input.startAt !== undefined) data.startAt = nullableDate(input.startAt);
  if (input.endAt !== undefined) data.endAt = nullableDate(input.endAt);
  return data;
}

async function createPromotion(siteId, input) {
  const data = buildPromotionData(input);
  return prisma.promotion.create({
    data: { ...data, siteId },
    select: PROMOTION_SELECT,
  });
}

async function getPromotion(siteId, id) {
  return prisma.promotion.findFirst({ where: { id, siteId }, select: PROMOTION_SELECT });
}

async function updatePromotion(siteId, id, input) {
  const existing = await prisma.promotion.findFirst({ where: { id, siteId } });
  if (!existing) {
    const error = new Error("Promotion not found");
    error.statusCode = 404;
    throw error;
  }
  const data = buildPromotionData({ ...existing, ...input });
  return prisma.promotion.update({ where: { id }, data, select: PROMOTION_SELECT });
}

async function setPromotionStatus(siteId, id, status) {
  const existing = await prisma.promotion.findFirst({ where: { id, siteId } });
  if (!existing) {
    const error = new Error("Promotion not found");
    error.statusCode = 404;
    throw error;
  }
  return prisma.promotion.update({ where: { id }, data: { status }, select: PROMOTION_SELECT });
}

module.exports = {
  listPromotions,
  listAdminPromotionConfigs,
  claimPromotion,
  createPromotion,
  getPromotion,
  updatePromotion,
  setPromotionStatus,
};
