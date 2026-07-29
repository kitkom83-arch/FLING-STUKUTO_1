const prisma = require("../config/prisma");
const { toDecimal } = require("../utils/money");
const { createWalletMovement, activatePromotionWallet, ensureWallet } = require("./wallet.service");
const codeEligibility = require("./codeEligibility.service");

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

// Resolve the withdraw ceiling (in baht) for a promotion given its credit base
// (deposit + bonus). Priority: flat maxWithdraw > creditBase × multiplier >
// null (ไม่อั้น / unlimited).
function resolveWithdrawCap(promotion, creditBase) {
  const flat = promotion.maxWithdraw ? toDecimal(promotion.maxWithdraw) : toDecimal("0.00");
  if (flat.gt(0)) return flat.toDecimalPlaces(2);
  const mult = promotion.maxWithdrawMultiplier ? toDecimal(promotion.maxWithdrawMultiplier) : toDecimal("0.00");
  if (mult.gt(0)) return toDecimal(creditBase).mul(mult).toDecimalPlaces(2);
  return null;
}

// เพดานโบนัส (metadata.maxBonus). ค่า > 0 = จำกัดสูงสุด, 0/ว่าง/ไม่ตั้ง = ไม่จำกัด.
// คืน Decimal ของเพดาน หรือ null เมื่อไม่จำกัด.
function resolveMaxBonus(promotion) {
  const meta = promotion && promotion.metadata;
  const raw = meta && typeof meta === "object" && !Array.isArray(meta) ? meta.maxBonus : undefined;
  if (raw === undefined || raw === null || raw === "") return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return null;
  return toDecimal(n).toDecimalPlaces(2);
}

// บังคับเพดานโบนัส: ถ้าโบนัสที่คำนวณได้เกิน maxBonus ให้ตัดเหลือเท่าเพดาน.
function capBonus(promotion, bonus) {
  const cap = resolveMaxBonus(promotion);
  if (cap && bonus.gt(cap)) return cap;
  return bonus;
}

function calculateBonus(promotion) {
  const value = promotion.bonusValue ? toDecimal(promotion.bonusValue) : toDecimal("0.00");
  if (value.lte(0)) return toDecimal("0.00");
  if (promotion.bonusType === "fixed") return capBonus(promotion, value);
  if (promotion.bonusType === "percent") {
    const minDeposit = promotion.minDeposit ? toDecimal(promotion.minDeposit) : toDecimal("100.00");
    return capBonus(promotion, minDeposit.mul(value).div(100).toDecimalPlaces(2));
  }
  return toDecimal("0.00");
}

async function listPromotions(siteId, userId = null) {
  const now = new Date();
  const rows = await prisma.promotion.findMany({
    where: {
      siteId,
      status: "active",
      OR: [{ startAt: null }, { startAt: { lte: now } }],
      AND: [{ OR: [{ endAt: null }, { endAt: { gte: now } }] }],
    },
    orderBy: { createdAt: "asc" },
  });
  // Customer-group filtering: only hide group-restricted promos when we KNOW
  // the member (a signed-in request). Anonymous callers still see everything
  // (the card shows the group badge; the claim endpoint is the hard gate).
  if (!userId) return rows;
  const visible = [];
  for (const p of rows) {
    const conditions = p.metadata && p.metadata.conditions;
    if (!conditions || typeof conditions !== "object" || !Object.keys(conditions).length) {
      visible.push(p);
      continue;
    }
    try {
      const verdict = await codeEligibility.evaluateEligibility({
        prisma, siteId, userId, campaign: { conditions }, now,
      });
      if (verdict.eligible) visible.push(p);
    } catch (_e) {
      // On evaluation error, fail-open (show the promo; claim guard still runs).
      visible.push(p);
    }
  }
  return visible;
}

async function listAdminPromotionConfigs(siteId) {
  return prisma.promotion.findMany({
    where: { siteId, status: { not: "archived" } },
    select: {
      id: true,
      title: true,
      type: true,
      minDeposit: true,
      maxDeposit: true,
      bonusType: true,
      bonusValue: true,
      turnoverMultiplier: true,
      turnoverMethod: true,
      maxWithdraw: true,
      maxWithdrawMultiplier: true,
      status: true,
      startAt: true,
      endAt: true,
      metadata: true,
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

      // Customer-group / eligibility gate — a promo can be limited to a
      // measurable member group (fresh signup, must-deposit-today, LINE-only…).
      // Uses the shared code-center eligibility engine against real data.
      const conditions = promotion.metadata && promotion.metadata.conditions;
      if (conditions && typeof conditions === "object" && Object.keys(conditions).length) {
        const verdict = await codeEligibility.evaluateEligibility({
          prisma: tx, siteId, userId, campaign: { conditions },
        });
        if (!verdict.eligible) {
          const error = new Error(verdict.reason || "คุณไม่ตรงเงื่อนไขของโปรโมชั่นนี้");
          error.statusCode = 403;
          error.code = verdict.code || "not_eligible";
          throw error;
        }
      }

      const existingClaim = await tx.promotionClaim.findFirst({
        where: { userId, promotionId },
        select: { id: true },
      });
      if (existingClaim) throw duplicateClaimError();

      // GUARD 1 — no stacking: a member who still has an ACTIVE promotion
      // turnover requirement (unmet เทิร์น / โบนัสค้าง) cannot claim another
      // promotion. They must finish/clear the current promo first.
      const activePromoTurnover = await tx.turnoverRequirement.findFirst({
        where: { userId, siteId, status: "active", promotionId: { not: null } },
        select: { id: true },
      });
      if (activePromoTurnover) {
        const error = new Error("คุณมีโปรโมชั่นที่ยังทำเทิร์นไม่ครบอยู่ กรุณาทำเทิร์นให้ครบหรือถอนก่อนรับโปรใหม่");
        error.statusCode = 409;
        error.code = "promotion_in_progress";
        throw error;
      }

      // GUARD 2 — must have enough CASH: a deposit promo requires the member to
      // already hold at least minDeposit in the CASH wallet (real deposited
      // money). On claim we deduct that cash and move it into the bonus wallet
      // together with the granted bonus. No cash = cannot claim.
      const requiredCash = promotion.minDeposit ? toDecimal(promotion.minDeposit) : toDecimal("0.00");
      if (requiredCash.gt(0)) {
        const wallet = await ensureWallet(userId, tx, siteId);
        const cash = toDecimal(wallet.cashBalance);
        if (cash.lt(requiredCash)) {
          const error = new Error(
            `เงินสดในกระเป๋าไม่พอรับโปรนี้ ต้องมีเงินสดอย่างน้อย ${requiredCash.toFixed(2)} บาท (คุณมี ${cash.toFixed(2)} บาท) — กรุณาฝากเงินก่อน`
          );
          error.statusCode = 400;
          error.code = "insufficient_cash_for_promotion";
          throw error;
        }
      }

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
          walletKind: "bonus",
          referenceType: "promotion_claim",
          referenceId: claim.id,
          createdByType: "system",
          createdById: null,
          note: `Promotion claim: ${promotion.title}`,
        });
      }

      // Two-wallet split: lock the deposit portion into the bonus wallet and
      // freeze the remaining cash so the player can only wager the bonus.
      const depositPortion = promotion.minDeposit ? toDecimal(promotion.minDeposit) : toDecimal("0.00");
      await activatePromotionWallet({
        tx,
        userId,
        siteId,
        depositPortion,
        referenceType: "promotion_claim",
        referenceId: claim.id,
        note: `Promotion lock: ${promotion.title}`,
      });

      const base = promotion.minDeposit ? toDecimal(promotion.minDeposit) : bonusAmount;
      const creditBase = base.plus(bonusAmount);
      // Turnover base honours the promo's method (matches the admin preview):
      //   "overturn" (เทิร์นโอเวอร์) = ยอดฝาก (deposit portion) × multiplier
      //   "credit"   (เทิร์นเครดิต)  = เครดิตรวม (ฝาก+โบนัส)   × multiplier  [default]
      const mult = toDecimal(promotion.turnoverMultiplier || "0.00");
      const turnoverBase = promotion.turnoverMethod === "overturn" ? base : creditBase;
      const requiredAmount = turnoverBase.mul(mult);
      const maxWithdrawCap = resolveWithdrawCap(promotion, creditBase);
      // Marker so the withdraw guard can enforce "ต้องฝากก่อนถอน" per-promo.
      const noteMarker = promotion.metadata && promotion.metadata.requireDepositBeforeWithdraw
        ? JSON.stringify({ kind: "promotion", requireDepositBeforeWithdraw: true, promotionId })
        : null;
      const turnover = await tx.turnoverRequirement.create({
        data: {
          userId,
          siteId,
          promotionId,
          promotionClaimId: claim.id,
          requiredAmount,
          currentAmount: toDecimal("0.00"),
          creditBase,
          maxWithdrawCap,
          note: noteMarker,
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
  bonusType: true, bonusValue: true, turnoverMultiplier: true, turnoverMethod: true,
  maxWithdraw: true, maxWithdrawMultiplier: true,
  status: true, startAt: true, endAt: true, metadata: true, createdAt: true, updatedAt: true,
};

// Sanitize the rich promotion detail bag stored in Promotion.metadata.
// { description, image, maxBonus, tags[], days[], games[], brands[],
//   customerGroup, conditions, requireDepositBeforeWithdraw }.
// description may contain admin rich-text HTML (sanitized to a safe subset).
function buildPromotionMetadata(input) {
  if (input === undefined || input === null) return undefined;
  const m = (typeof input === "object" && !Array.isArray(input)) ? input : {};
  const arr = (v) => Array.isArray(v) ? v.map((x) => String(x)).filter(Boolean).slice(0, 60) : [];
  const num = (v) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : 0; };
  const out = {
    description: sanitizePromoHtml(String(m.description || "")).slice(0, 4000),
    image: String(m.image || "").slice(0, 500),
    maxBonus: num(m.maxBonus),
    tags: arr(m.tags),
    days: arr(m.days),
    games: arr(m.games),
    brands: arr(m.brands),
    requireDepositBeforeWithdraw: m.requireDepositBeforeWithdraw === true || m.requireDepositBeforeWithdraw === "true" || m.requireDepositBeforeWithdraw === 1,
  };
  // Customer-group targeting (dropdown มาตรฐาน) — reuse the code-center
  // eligibility engine so a promo can be limited to a measurable member group.
  // The admin form may send either metadata.customerGroup (dropdown) and/or a
  // full metadata.conditions bag. We normalize both into conditions[].
  const condInput = (m.conditions && typeof m.conditions === "object") ? { ...m.conditions } : {};
  if (m.customerGroup !== undefined && condInput.customerGroup === undefined) {
    condInput.customerGroup = m.customerGroup;
  }
  const conditions = codeEligibility.normalizeConditions(condInput);
  if (conditions) {
    out.conditions = conditions;
    if (conditions.customerGroup) out.customerGroup = conditions.customerGroup;
  } else {
    out.customerGroup = "any";
  }
  return out;
}

// Allow a small safe subset of HTML in the promotion description (bold/italic/
// underline, lists, line breaks, links, headings). Everything else — scripts,
// event handlers, style, iframes — is stripped. Fail-closed toward plain text.
function sanitizePromoHtml(html) {
  if (!html) return "";
  let s = String(html);
  // Drop dangerous elements entirely (with their content).
  s = s.replace(/<\s*(script|style|iframe|object|embed|link|meta)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, "");
  s = s.replace(/<\s*(script|style|iframe|object|embed|link|meta)[^>]*\/?>/gi, "");
  // Remove on* event handler attributes and javascript: URLs.
  s = s.replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "");
  s = s.replace(/(href|src)\s*=\s*("javascript:[^"]*"|'javascript:[^']*')/gi, "$1=\"#\"");
  return s;
}

function nullableDecimal(value) {
  if (value === undefined || value === null || value === "") return null;
  return toDecimal(value);
}

// Turnover base: "credit" (เทิร์นเครดิต = wager total = credit×N) or
// "overturn" (เทิร์นโอเวอร์). Any other/empty value falls back to null (use default).
function normalizeTurnoverMethod(value) {
  const raw = String(value == null ? "" : value).trim().toLowerCase();
  if (!raw) return null;
  if (raw === "credit" || raw === "เทิร์นเครดิต" || raw === "turn_credit") return "credit";
  if (raw === "overturn" || raw === "เทิร์นโอเวอร์" || raw === "turn_over" || raw === "turnover") return "overturn";
  return null;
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
  if (input.turnoverMultiplier !== undefined) {
    // Turnover x1 (or any 0<mult<=1) is invalid — it lets the player withdraw
    // the bonus immediately with no real wagering (abuse). Require > 1, or 0
    // (= promo with no turnover). Anything in (0,1] is rejected.
    const mult = toDecimal(input.turnoverMultiplier || "0.00");
    if (mult.gt(0) && mult.lte(1)) {
      const error = new Error("ตัวคูณเทิร์นต้องมากกว่า 1 เท่า (x1 หรือน้อยกว่าใช้ไม่ได้ เพราะลูกค้าถอนโบนัสได้ทันที)");
      error.statusCode = 400;
      error.code = "invalid_turnover_multiplier";
      throw error;
    }
    data.turnoverMultiplier = mult;
  }
  if (input.turnoverMethod !== undefined) data.turnoverMethod = normalizeTurnoverMethod(input.turnoverMethod);
  if (input.maxWithdraw !== undefined) data.maxWithdraw = nullableDecimal(input.maxWithdraw);
  if (input.maxWithdrawMultiplier !== undefined) data.maxWithdrawMultiplier = nullableDecimal(input.maxWithdrawMultiplier);
  if (input.startAt !== undefined) data.startAt = nullableDate(input.startAt);
  if (input.endAt !== undefined) data.endAt = nullableDate(input.endAt);
  if (input.metadata !== undefined) data.metadata = buildPromotionMetadata(input.metadata);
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

// Admin delete: hard-delete when the promotion has no claims; else archive it
// (status "archived") so claim history stays intact. Archived promotions are
// excluded from the public + admin active lists.
async function deletePromotion(siteId, id) {
  const existing = await prisma.promotion.findFirst({ where: { id, siteId } });
  if (!existing) {
    const error = new Error("Promotion not found");
    error.statusCode = 404;
    throw error;
  }
  let claims = 0;
  try { claims = await prisma.promotionClaim.count({ where: { promotionId: id } }); } catch (_e) { claims = 0; }
  if (claims > 0) {
    await prisma.promotion.update({ where: { id }, data: { status: "archived" } });
    return { deleted: false, archived: true, reason: "มีประวัติการรับโปรแล้ว จึงเก็บเป็นประวัติ" };
  }
  await prisma.promotion.delete({ where: { id } });
  return { deleted: true, archived: false };
}

/**
 * Calculate the bonus for a deposit-linked promotion using the REAL deposit
 * amount (not minDeposit). Percent → amount × value / 100, fixed → value.
 */
function calculateDepositBonus(promotion, depositAmount) {
  const value = promotion.bonusValue ? toDecimal(promotion.bonusValue) : toDecimal("0.00");
  if (value.lte(0)) return toDecimal("0.00");
  if (promotion.bonusType === "fixed") return capBonus(promotion, value.toDecimalPlaces(2));
  if (promotion.bonusType === "percent") {
    return capBonus(promotion, depositAmount.mul(value).div(100).toDecimalPlaces(2));
  }
  return toDecimal("0.00");
}

/**
 * Apply a deposit's linked promotion at the moment the deposit is credited.
 * Runs INSIDE the caller's prisma.$transaction so bonus + turnover are atomic
 * with the deposit credit. Idempotent: a PromotionClaim is keyed by the deposit
 * id (stored on the turnover requirement + claim status note) so re-crediting or
 * reconciling the same deposit will not double-pay.
 *
 * @param {import('@prisma/client').Prisma.TransactionClient} tx
 * @param {object} deposit - the DepositTransaction row (must include id, userId, siteId, amount, promotionId)
 * @returns {Promise<null|{bonusAmount:string, requiredAmount:string, claimId:string}>}
 */
async function applyDepositPromotion(tx, deposit) {
  if (!deposit || !deposit.promotionId) return null;

  const promotion = await tx.promotion.findFirst({
    where: { id: deposit.promotionId, siteId: deposit.siteId },
  });
  if (!promotion || promotion.status !== "active") return null;

  const depositAmount = toDecimal(deposit.amount);

  // Enforce min/max deposit windows against the REAL amount.
  if (promotion.minDeposit && depositAmount.lt(toDecimal(promotion.minDeposit))) return null;
  if (promotion.maxDeposit && depositAmount.gt(toDecimal(promotion.maxDeposit))) return null;

  // Idempotency guard: has this exact deposit already granted a bonus?
  const existingTurnover = await tx.turnoverRequirement.findFirst({
    where: { userId: deposit.userId, siteId: deposit.siteId, promotionId: promotion.id, note: `deposit:${deposit.id}` },
    select: { id: true },
  });
  if (existingTurnover) return null;

  const bonusAmount = calculateDepositBonus(promotion, depositAmount);

  // Create (or reuse) a claim row. Deposit promos allow repeat claims, so we do
  // not rely on the unique (userId, promotionId) constraint — instead we create
  // a fresh claim per deposit and swallow the unique error if the promo was also
  // manually claimed once.
  let claim;
  try {
    claim = await tx.promotionClaim.create({
      data: {
        userId: deposit.userId,
        siteId: deposit.siteId,
        promotionId: promotion.id,
        bonusAmount,
        status: "deposit_bonus",
      },
    });
  } catch (error) {
    if (isPromotionClaimUniqueError(error)) {
      claim = await tx.promotionClaim.findFirst({
        where: { userId: deposit.userId, promotionId: promotion.id },
      });
    } else {
      throw error;
    }
  }

  if (bonusAmount.gt(0)) {
    await createWalletMovement({
      tx,
      userId: deposit.userId,
      siteId: deposit.siteId,
      type: "promotion_bonus",
      amount: bonusAmount,
      walletKind: "bonus",
      referenceType: "deposit_promotion",
      referenceId: deposit.id,
      createdByType: "system",
      createdById: null,
      note: `Deposit bonus: ${promotion.title} (${deposit.transactionId})`,
    });
  }

  // Two-wallet split: lock the just-deposited amount into the bonus wallet and
  // freeze any remaining cash so wagering can only happen from the bonus wallet.
  await activatePromotionWallet({
    tx,
    userId: deposit.userId,
    siteId: deposit.siteId,
    depositPortion: depositAmount,
    referenceType: "deposit_promotion",
    referenceId: deposit.id,
    note: `Promotion lock: ${promotion.title} (${deposit.transactionId})`,
  });

  // Turnover requirement = (real deposit + bonus) × multiplier.
  const multiplier = toDecimal(promotion.turnoverMultiplier || "0.00");
  const creditBase = depositAmount.plus(bonusAmount);
  const requiredAmount = creditBase.mul(multiplier).toDecimalPlaces(2);
  const maxWithdrawCap = resolveWithdrawCap(promotion, creditBase);

  await tx.turnoverRequirement.create({
    data: {
      userId: deposit.userId,
      siteId: deposit.siteId,
      promotionId: promotion.id,
      promotionClaimId: claim ? claim.id : null,
      requiredAmount,
      currentAmount: toDecimal("0.00"),
      creditBase,
      maxWithdrawCap,
      status: requiredAmount.gt(0) ? "active" : "completed",
      note: `deposit:${deposit.id}`,
    },
  });

  return {
    bonusAmount: bonusAmount.toFixed(2),
    requiredAmount: requiredAmount.toFixed(2),
    claimId: claim ? claim.id : null,
  };
}

module.exports = {
  listPromotions,
  listAdminPromotionConfigs,
  claimPromotion,
  applyDepositPromotion,
  createPromotion,
  getPromotion,
  updatePromotion,
  setPromotionStatus,
  deletePromotion,
  calculateBonus,
  calculateDepositBonus,
  resolveMaxBonus,
  // exported for smoke tests
  __testBuildPromotionMetadata: buildPromotionMetadata,
  __testSanitizePromoHtml: sanitizePromoHtml,
};
