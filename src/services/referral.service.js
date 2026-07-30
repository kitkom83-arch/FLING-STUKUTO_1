"use strict";

const prisma = require("../config/prisma");
const activityConfig = require("./activityConfig.service");
const { toDecimal } = require("../utils/money");

// Affiliate / referral system.
// - Every member has a stable referral CODE derived from their user id.
// - A new member can register with a referrer's code (once, immutable).
// - When the referred member makes a qualifying deposit (>= minDeposit), the
//   referrer is rewarded `bonusAmount` (credit or point), once per referred
//   member, subject to maxPerReferrer. Everything is idempotent + atomic.

const CODE_PREFIX = "REF";

function referralCodeFor(userId) {
  // Deterministic short code from the cuid tail (uppercased). Stable per user.
  const tail = String(userId || "").replace(/[^a-zA-Z0-9]/g, "").slice(-8).toUpperCase();
  return `${CODE_PREFIX}${tail}`;
}

async function getConfig(siteId) {
  const row = await activityConfig.get(siteId, "referral");
  const v = row.value || {};
  // Multi-tier % (demowebs "ระดับขั้นแนะนำเพื่อน"). Sanitize into a clean array.
  const tiers = Array.isArray(v.tiers)
    ? v.tiers.map((t, i) => ({
        rank: Number(t.rank || i + 1),
        percent: Number(t.percent || 0),
        enabled: t.enabled !== false,
      }))
    : [];
  const unlockConditions = Array.isArray(v.unlockConditions)
    ? v.unlockConditions.map((c, i) => ({
        rank: Number(c.rank || i + 1),
        loss: Number(c.loss || 0),
        deposit: Number(c.deposit || 0),
        play: Number(c.play || 0),
        message: String(c.message || ""),
        enabled: c.enabled !== false,
      }))
    : [];
  return {
    enabled: row.enabled !== false,
    bonusType: v.bonusType === "point" ? "point" : "credit",
    bonusAmount: Number(v.bonusAmount || 0),
    minDeposit: Number(v.minDeposit || 0),
    maxPerReferrer: Number(v.maxPerReferrer || 0),
    rules: v.rules || "",
    name: v.name || "ระบบแนะนำเพื่อน",
    // Tab 1 fields (back-compat: default to the simple single-tier behaviour)
    calcMode: v.calcMode === "manual" ? "manual" : "realtime",
    depositType: ["bonus", "nobonus", "both"].includes(v.depositType) ? v.depositType : "both",
    calcBasis: ["deposit", "loss", "play"].includes(v.calcBasis) ? v.calcBasis : "deposit",
    tiers,
    unlockConditions,
    // Tab 2 "กระเป๋าแนะนำเพื่อน" — referral wallet withdraw rules (credit + cash).
    wallet: sanitizeWallet(v.wallet),
    // Tab 3 "แนะนำเพื่อนรับเครดิตฟรี" — referral free-credit campaign.
    freeCredit: sanitizeFreeCredit(v.freeCredit),
  };
}

// Sanitize the Tab 3 referral free-credit campaign config.
function sanitizeFreeCredit(fc) {
  fc = fc && typeof fc === "object" ? fc : {};
  const num = (x, d = 0) => { const n = Number(x); return Number.isFinite(n) && n >= 0 ? n : d; };
  const arr = (x) => (Array.isArray(x) ? x.map(String).filter(Boolean).slice(0, 100) : []);
  const dt = (x) => { if (!x) return null; const d = new Date(x); return Number.isNaN(d.getTime()) ? null : d.toISOString(); };
  const rf = fc.referrer && typeof fc.referrer === "object" ? fc.referrer : {};
  const rd = fc.referred && typeof fc.referred === "object" ? fc.referred : {};
  return {
    enabled: fc.enabled === true,
    bonusName: String(fc.bonusName || "แนะนำเพื่อน พารวย").slice(0, 120),
    startAt: dt(fc.startAt), endAt: dt(fc.endAt),
    rounds: num(fc.rounds, 1),
    creditInstant: num(fc.creditInstant),
    creditConditional: num(fc.creditConditional),
    creditMax: num(fc.creditMax),
    withdrawCap: num(fc.withdrawCap),
    turnover: num(fc.turnover, 1),
    turnoverMethod: fc.turnoverMethod === "overturn" ? "overturn" : "credit",
    games: arr(fc.games), vendors: arr(fc.vendors),
    referrer: {
      calcFrom: String(rf.calcFrom || "deposit"),
      calcBasis: String(rf.calcBasis || "total"),
      depositBonus: num(rf.depositBonus, 100),
      depositNoBonus: num(rf.depositNoBonus, 100),
      perDeposit: num(rf.perDeposit, 1),
    },
    referred: {
      mustDeposit: num(rd.mustDeposit, 100),
      percent: num(rd.percent, 20),
      depositType: String(rd.depositType || "any"),
    },
    rules: String(fc.rules || "").slice(0, 4000),
  };
}

// Sanitize the referral-wallet withdraw settings (2 modes: credit + cash).
function sanitizeWallet(w) {
  const one = (m) => {
    m = m && typeof m === "object" ? m : {};
    const arr = (x) => (Array.isArray(x) ? x.map(String).filter(Boolean).slice(0, 100) : []);
    const num = (x) => { const n = Number(x); return Number.isFinite(n) && n >= 0 ? n : 0; };
    return {
      enabled: m.enabled === true,
      minWithdraw: num(m.minWithdraw),
      maxWithdraw: num(m.maxWithdraw),
      turnover: num(m.turnover),
      withdrawCap: num(m.withdrawCap),
      calcType: String(m.calcType || "all"),
      games: arr(m.games),
      vendors: arr(m.vendors),
    };
  };
  const src = w && typeof w === "object" ? w : {};
  return { credit: one(src.credit), cash: one(src.cash) };
}

async function findUserByReferralCode(siteId, code) {
  const clean = String(code || "").trim().toUpperCase();
  if (!clean.startsWith(CODE_PREFIX)) return null;
  const tail = clean.slice(CODE_PREFIX.length).toLowerCase();
  if (!tail) return null;
  // Match users whose id ends with the tail (cuid). Fetch candidates by suffix.
  const users = await prisma.user.findMany({
    where: { siteId },
    select: { id: true },
  });
  const match = users.find((u) => referralCodeFor(u.id) === clean);
  return match ? match.id : null;
}

// Called during registration when a new member supplies a referrer's code.
// Creates a pending Referral row linking referrer -> referred. Idempotent:
// a referred member can only be linked once, and cannot refer themselves.
async function registerReferral({ siteId, referredUserId, code, tx = prisma }) {
  const cfg = await getConfig(siteId);
  if (!cfg.enabled) return null;
  const referrerId = await findUserByReferralCode(siteId, code);
  if (!referrerId) return null;
  if (referrerId === referredUserId) return null;

  const existing = await tx.referral.findUnique({ where: { referredId: referredUserId } });
  if (existing) return existing;

  return tx.referral.create({
    data: {
      siteId,
      referrerId,
      referredId: referredUserId,
      status: "pending",
      bonusType: cfg.bonusType,
      bonusAmount: toDecimal(cfg.bonusAmount).toFixed(2),
    },
  });
}

// Compute the referrer payout for a qualifying deposit.
//
// Back-compat: when no enabled tiers are configured, we keep the original
// behaviour — a flat `bonusAmount` (the "โบนัสต่อเพื่อน 1 คน" field).
//
// When tiers ARE configured (demowebs "ระดับขั้นแนะนำเพื่อน"), the payout is a
// PERCENTAGE of a base amount chosen by `calcBasis`:
//   - deposit -> the referred member's deposit amount (available at approval)
//   - loss/play -> not known at deposit time, so we fall back to depositAmount
//     as the base (conservative; a future loss/play hook can re-compute).
// The tier that applies is the highest-rank tier whose matching unlock
// threshold (unlockConditions[rank].deposit) is met by the deposit. If no
// unlock rows exist, tier 1 (lowest rank) applies immediately.
//
// Returns { amount, tierRank, percent, basis, mode } where mode is "flat" or
// "tier". Amount is a plain Number (rounded to 2dp).
function computeReferralPayout(cfg, { depositAmount }) {
  const dep = toDecimal(depositAmount);
  const enabledTiers = (cfg.tiers || [])
    .filter((t) => t.enabled && Number(t.percent) > 0)
    .sort((a, b) => a.rank - b.rank);

  // No usable tiers -> flat bonus (original behaviour).
  if (enabledTiers.length === 0) {
    return {
      amount: Number(toDecimal(cfg.bonusAmount).toFixed(2)),
      tierRank: null,
      percent: null,
      basis: cfg.calcBasis,
      mode: "flat",
    };
  }

  // Base amount for the percentage. Only "deposit" is knowable at approval;
  // loss/play fall back to the deposit so the referrer still gets paid.
  const base = dep;

  // Highest-rank tier whose unlock threshold is satisfied by this deposit.
  // unlockConditions is keyed by rank; a missing/zero threshold means "no
  // requirement" so that tier is always unlocked.
  const unlockByRank = {};
  for (const c of cfg.unlockConditions || []) {
    if (c.enabled === false) continue;
    unlockByRank[Number(c.rank)] = c;
  }
  let chosen = null;
  for (const t of enabledTiers) {
    const uc = unlockByRank[t.rank];
    const need = uc ? toDecimal(uc.deposit || 0) : toDecimal(0);
    if (dep.gte(need)) chosen = t; // keep climbing while thresholds are met
    else break; // ordered by rank; once a threshold fails, stop
  }
  if (!chosen) chosen = enabledTiers[0]; // safety: at least tier 1

  const amount = base.mul(toDecimal(chosen.percent)).div(100);
  return {
    amount: Number(amount.toFixed(2)),
    tierRank: chosen.rank,
    percent: chosen.percent,
    basis: cfg.calcBasis,
    mode: "tier",
  };
}

// Hook called when a deposit is approved for the referred member. If the
// deposit meets the config minDeposit and the referral is still pending, the
// referrer is rewarded once. Runs inside the deposit approval transaction.
async function awardOnQualifyingDeposit({ tx, siteId, referredUserId, depositAmount, req = null }) {
  // Per-site feature flag: skip the whole affiliate payout if turned off.
  if (!(await activityConfig.isFeatureEnabled(siteId, "affiliate"))) return null;
  const cfg = await getConfig(siteId);
  if (!cfg.enabled) return null;
  // Payout can come from a flat bonus OR a tier percentage; require at least one.
  const hasTiers = (cfg.tiers || []).some((t) => t.enabled && Number(t.percent) > 0);
  if (cfg.bonusAmount <= 0 && !hasTiers) return null;

  const referral = await tx.referral.findUnique({ where: { referredId: referredUserId } });
  if (!referral || referral.status === "rewarded") return null;

  if (toDecimal(depositAmount).lt(toDecimal(cfg.minDeposit))) return null;

  // Enforce maxPerReferrer cap (0 = unlimited).
  if (cfg.maxPerReferrer > 0) {
    const rewardedCount = await tx.referral.count({
      where: { siteId, referrerId: referral.referrerId, status: "rewarded" },
    });
    if (rewardedCount >= cfg.maxPerReferrer) {
      await tx.referral.update({
        where: { id: referral.id },
        data: { status: "qualified", qualifiedAt: new Date() },
      });
      return { rewarded: false, reason: "max_per_referrer_reached" };
    }
  }

  // Compute the actual payout (flat bonus or tier percentage of the deposit).
  const payout = computeReferralPayout(cfg, { depositAmount });
  const payAmount = toDecimal(payout.amount);
  if (payAmount.lte(0)) {
    // Nothing to pay (e.g. 0% tier) — mark qualified so we don't retry forever.
    await tx.referral.update({
      where: { id: referral.id },
      data: { status: "qualified", qualifiedAt: referral.qualifiedAt || new Date() },
    });
    return { rewarded: false, reason: "zero_payout" };
  }
  const noteSuffix = payout.mode === "tier"
    ? ` tier ${payout.tierRank} (${payout.percent}% of ${payout.basis})`
    : "";

  // Pay the referrer.
  if (cfg.bonusType === "point") {
    // Add points directly inside the current transaction (point.service opens
    // its own tx and requires an admin actor, so we can't reuse it here).
    const referrer = await tx.user.findUnique({ where: { id: referral.referrerId } });
    if (referrer) {
      const before = toDecimal(referrer.points);
      const delta = payAmount;
      const after = before.plus(delta);
      await tx.user.update({ where: { id: referral.referrerId }, data: { points: after } });
      await tx.pointLedger.create({
        data: {
          userId: referral.referrerId,
          siteId,
          before,
          amount: delta,
          after,
          reason: "referral_bonus",
          referenceType: "referral",
          referenceId: referral.id,
          createdByType: "system",
          createdById: null,
        },
      });
    }
  } else {
    const walletService = require("./wallet.service");
    // Pay into the dedicated referral pocket so it carries its own withdraw
    // rules (Tab 2 "กระเป๋าแนะนำเพื่อน") and stays separate from cash.
    await walletService.createWalletMovement({
      tx,
      userId: referral.referrerId,
      siteId,
      type: "commission",
      amount: payout.amount,
      walletKind: "referral",
      referenceType: "referral",
      referenceId: referral.id,
      createdByType: "system",
      createdById: null,
      note: `Referral bonus (referred ${referredUserId})${noteSuffix}`,
    });
  }

  return tx.referral.update({
    where: { id: referral.id },
    data: {
      status: "rewarded",
      qualifiedAt: referral.qualifiedAt || new Date(),
      rewardedAt: new Date(),
      bonusType: cfg.bonusType,
      bonusAmount: payAmount.toFixed(2),
    },
  });
}

// Member-facing: move earnings from the referral pocket into the main cash
// wallet so they can then be withdrawn like normal cash. This is where the
// Tab 2 "กระเป๋าแนะนำเพื่อน" withdraw rules are enforced (min/max/cap). We move
// into cash (rather than paying out directly) so the existing, well-tested
// withdrawal flow stays untouched.
//
// Rule source: cfg.wallet.credit (referral bonus is paid as credit). If that
// mode is disabled we fall back to cfg.wallet.cash, and if neither is enabled
// we apply no extra limits (just the pocket balance).
async function redeemReferralWallet({ siteId, userId, amount }) {
  const cfg = await getConfig(siteId);
  const walletService = require("./wallet.service");
  const wallet = await walletService.ensureWallet(userId, prisma, siteId);
  const available = toDecimal(wallet.referralBalance || 0);

  const req = toDecimal(amount);
  if (!req.isFinite() || req.lte(0)) {
    const e = new Error("จำนวนเงินไม่ถูกต้อง"); e.statusCode = 400; throw e;
  }
  if (req.gt(available)) {
    const e = new Error("ยอดกระเป๋าแนะนำเพื่อนไม่พอ"); e.statusCode = 400; throw e;
  }

  // Pick the active rule set (credit first, then cash).
  const w = cfg.wallet || {};
  const rule = (w.credit && w.credit.enabled) ? w.credit
    : ((w.cash && w.cash.enabled) ? w.cash : null);

  if (rule) {
    const amt = Number(req.toFixed(2));
    if (rule.minWithdraw > 0 && amt < rule.minWithdraw) {
      const e = new Error(`ถอนกระเป๋าแนะนำเพื่อนขั้นต่ำ ${rule.minWithdraw.toFixed(2)} บาท`); e.statusCode = 400; throw e;
    }
    if (rule.maxWithdraw > 0 && amt > rule.maxWithdraw) {
      const e = new Error(`ถอนกระเป๋าแนะนำเพื่อนสูงสุด ${rule.maxWithdraw.toFixed(2)} บาท/ครั้ง`); e.statusCode = 400; throw e;
    }
    // withdrawCap = lifetime/at-once ceiling on how much of the pocket may be
    // cashed out. Enforce as a per-transaction ceiling here (conservative).
    if (rule.withdrawCap > 0 && amt > rule.withdrawCap) {
      const e = new Error(`ถอนกระเป๋าแนะนำเพื่อนได้ไม่เกิน ${rule.withdrawCap.toFixed(2)} บาท`); e.statusCode = 400; throw e;
    }
  }

  // Atomic: debit referral pocket, credit cash pocket. Two ledger rows keep a
  // clear audit trail (referral out -> cash in).
  return prisma.$transaction(async (tx) => {
    const refId = `refwallet_${userId}_${Date.now()}`;
    await walletService.createWalletMovement({
      tx, userId, siteId,
      type: "wallet_transfer_out",
      amount: Number(req.toFixed(2)),
      walletKind: "referral",
      referenceType: "referral_redeem", referenceId: refId,
      createdByType: "member", createdById: userId,
      note: "โอนกระเป๋าแนะนำเพื่อน → กระเป๋าหลัก",
    });
    await walletService.createWalletMovement({
      tx, userId, siteId,
      type: "wallet_transfer_in",
      amount: Number(req.toFixed(2)),
      walletKind: "cash",
      referenceType: "referral_redeem", referenceId: refId,
      createdByType: "member", createdById: userId,
      note: "รับจากกระเป๋าแนะนำเพื่อน",
    });
    const after = await walletService.ensureWallet(userId, tx, siteId);
    return {
      moved: Number(req.toFixed(2)),
      referralBalance: Number(toDecimal(after.referralBalance || 0).toFixed(2)),
      cashBalance: Number(toDecimal(after.cashBalance || 0).toFixed(2)),
    };
  });
}

function maskName(user) {
  if (!user) return "-";
  const base = user.username || user.phone || user.id || "";
  const s = String(base);
  if (s.length <= 4) return s;
  return s.slice(0, 3) + "***" + s.slice(-2);
}

// Member-facing: my referral code/link, my invited members, total earned.
async function getMyReferral({ siteId, userId, baseUrl = "" }) {
  const cfg = await getConfig(siteId);
  const code = referralCodeFor(userId);
  const referrals = await prisma.referral.findMany({
    where: { siteId, referrerId: userId },
    include: { referred: { select: { id: true, username: true, phone: true, createdAt: true } } },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  const rewarded = referrals.filter((r) => r.status === "rewarded");
  const totalEarned = rewarded.reduce((sum, r) => sum.plus(toDecimal(r.bonusAmount)), toDecimal(0));

  // Referral wallet pocket balance + withdraw rule (Tab 2) for the member UI.
  const walletService = require("./wallet.service");
  const acct = await walletService.getWalletSummary(userId, siteId);
  const refBal = Number(toDecimal(acct.referralBalance || 0).toFixed(2));
  const wcfg = cfg.wallet || {};
  const activeRule = (wcfg.credit && wcfg.credit.enabled) ? wcfg.credit
    : ((wcfg.cash && wcfg.cash.enabled) ? wcfg.cash : null);
  const walletRule = activeRule
    ? {
        enabled: true,
        minWithdraw: Number(activeRule.minWithdraw || 0),
        maxWithdraw: Number(activeRule.maxWithdraw || 0),
        turnover: Number(activeRule.turnover || 0),
        withdrawCap: Number(activeRule.withdrawCap || 0),
      }
    : { enabled: false };

  // Public-facing tier ladder (only enabled tiers, sorted, with their unlock
  // deposit threshold) so the member can see "ชวนถึงชั้นไหน ได้กี่ %".
  const unlockByRank = {};
  for (const c of cfg.unlockConditions || []) unlockByRank[Number(c.rank)] = c;
  const tierLadder = (cfg.tiers || [])
    .filter((t) => t.enabled && Number(t.percent) > 0)
    .sort((a, b) => a.rank - b.rank)
    .map((t) => ({
      rank: t.rank,
      percent: t.percent,
      unlockDeposit: unlockByRank[t.rank] ? Number(unlockByRank[t.rank].deposit || 0) : 0,
    }));

  // Free-credit campaign — only surface it to members when enabled AND within
  // its active date window (empty dates = always active).
  const fc = cfg.freeCredit || {};
  const now = Date.now();
  const startsOk = !fc.startAt || new Date(fc.startAt).getTime() <= now;
  const endsOk = !fc.endAt || new Date(fc.endAt).getTime() >= now;
  const freeCredit = (fc.enabled && startsOk && endsOk)
    ? {
        active: true,
        bonusName: fc.bonusName || "แนะนำเพื่อน พารวย",
        creditInstant: Number(fc.creditInstant || 0),
        creditConditional: Number(fc.creditConditional || 0),
        creditMax: Number(fc.creditMax || 0),
        rounds: Number(fc.rounds || 0),
        turnover: Number(fc.turnover || 0),
        withdrawCap: Number(fc.withdrawCap || 0),
        startAt: fc.startAt || null,
        endAt: fc.endAt || null,
        rules: fc.rules || "",
      }
    : { active: false };

  return {
    enabled: cfg.enabled,
    name: cfg.name,
    code,
    link: baseUrl ? `${baseUrl}/member?ref=${code}` : `?ref=${code}`,
    bonusType: cfg.bonusType,
    bonusAmount: cfg.bonusAmount,
    minDeposit: cfg.minDeposit,
    rules: cfg.rules,
    calcBasis: cfg.calcBasis,
    tierLadder,
    freeCredit,
    referralBalance: refBal,
    walletRule,
    summary: {
      invited: referrals.length,
      rewarded: rewarded.length,
      pending: referrals.filter((r) => r.status !== "rewarded").length,
      totalEarned: totalEarned.toFixed(2),
    },
    invited: referrals.map((r) => ({
      name: maskName(r.referred),
      status: r.status,
      bonusAmount: toDecimal(r.bonusAmount).toFixed(2),
      bonusType: r.bonusType,
      joinedAt: r.referred ? r.referred.createdAt : r.createdAt,
      rewardedAt: r.rewardedAt,
    })),
  };
}

// Admin-facing: list all referrals with referrer + referred info + summary.
async function listAdminReferrals({ siteId, query = {} }) {
  const take = Math.min(Number(query.limit || 100), 200);
  const where = { siteId };
  if (query.status) where.status = String(query.status);
  const [rows, counts] = await Promise.all([
    prisma.referral.findMany({
      where,
      include: {
        referrer: { select: { id: true, username: true, phone: true } },
        referred: { select: { id: true, username: true, phone: true, createdAt: true } },
      },
      orderBy: { createdAt: "desc" },
      take,
    }),
    prisma.referral.groupBy({ by: ["status"], where: { siteId }, _count: true }),
  ]);
  const byStatus = {};
  let totalPaid = toDecimal(0);
  for (const c of counts) byStatus[c.status] = c._count;
  for (const r of rows) if (r.status === "rewarded") totalPaid = totalPaid.plus(toDecimal(r.bonusAmount));
  return {
    summary: {
      total: rows.length,
      pending: byStatus.pending || 0,
      qualified: byStatus.qualified || 0,
      rewarded: byStatus.rewarded || 0,
      totalPaid: totalPaid.toFixed(2),
    },
    rows: rows.map((r) => ({
      id: r.id,
      referrer: { username: r.referrer && r.referrer.username, phone: r.referrer && r.referrer.phone },
      referred: { username: r.referred && r.referred.username, phone: r.referred && r.referred.phone },
      status: r.status,
      bonusType: r.bonusType,
      bonusAmount: toDecimal(r.bonusAmount).toFixed(2),
      createdAt: r.createdAt,
      qualifiedAt: r.qualifiedAt,
      rewardedAt: r.rewardedAt,
    })),
  };
}

module.exports = {
  referralCodeFor,
  findUserByReferralCode,
  getConfig,
  registerReferral,
  awardOnQualifyingDeposit,
  redeemReferralWallet,
  getMyReferral,
  listAdminReferrals,
  // Exposed for unit tests of the tier/flat payout logic.
  __testComputeReferralPayout: computeReferralPayout,
};
