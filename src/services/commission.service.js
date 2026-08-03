"use strict";

const prisma = require("../config/prisma");
const activityConfig = require("./activityConfig.service");
const { currentPeriod } = require("./rebate.service");
const { toDecimal } = require("../utils/money");

// Commission (คอมมิชชั่น). A referrer earns commissionPercent of their downline's
// (referred members') turnover or net loss over a period. Builds on the Referral
// network. One claim per referrer per period (idempotent via CommissionClaim).

// Hard ceiling for any commission percent. Guards against a mis-configured
// 99% payout draining the house. Applied at sanitize + compute time.
const MAX_COMMISSION_PERCENT = 30;
function clampPercent(v) {
  const n = Number(v || 0);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(n, MAX_COMMISSION_PERCENT);
}

// --- demowebs-style tier % per ranking + receive channels (config only, back-compat) ---
function sanitizeTiers(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 30).map((t, i) => ({
    rank: String((t && t.rank) || `tier${i + 1}`).slice(0, 40),
    percent: clampPercent((t && t.percent) || 0),
    dailyLimit: Math.max(0, Math.floor(Number((t && t.dailyLimit) || 0))),
    enabled: !(t && t.enabled === false),
  }));
}

function sanitizeChannel(raw) {
  const c = raw || {};
  const method = c.turnoverMethod === "overturn" ? "overturn" : "credit";
  return {
    enabled: c.enabled === true,
    minPayout: Math.max(0, Number(c.minPayout || 0)),
    maxPayout: Math.max(0, Number(c.maxPayout || 0)),
    withdrawCap: Math.max(0, Number(c.withdrawCap || 0)),
    turnover: Math.max(0, Number(c.turnover || 0)),
    turnoverMethod: method,
    timeStart: String(c.timeStart || "").slice(0, 5),
    timeEnd: String(c.timeEnd || "").slice(0, 5),
    games: Array.isArray(c.games) ? c.games.slice(0, 100).map((g) => String(g).slice(0, 60)) : [],
  };
}

async function getConfig(siteId) {
  const row = await activityConfig.get(siteId, "commission");
  const v = row.value || {};
  const periodType = ["daily", "weekly", "monthly"].includes(v.periodType) ? v.periodType : "daily";
  const channels = v.channels || {};
  return {
    enabled: row.enabled !== false,
    name: v.name || "คอมมิชชั่นสายแนะนำ",
    basis: v.basis === "loss" ? "loss" : "turnover",
    periodType,
    commissionPercent: clampPercent(v.commissionPercent || 0),
    minPayout: Number(v.minPayout || 0),
    maxPayout: Number(v.maxPayout || 0),
    bonusType: v.bonusType === "point" ? "point" : "credit",
    rules: v.rules || "",
    // demowebs-style extensions (config + admin UI; tier % applied in claim below)
    useTiers: v.useTiers === true,
    tiers: sanitizeTiers(v.tiers),
    claimOneOf: v.claimOneOf === true,
    resetDay: Math.max(0, Math.min(31, Math.floor(Number(v.resetDay || 0)))),
    calcStartAt: v.calcStartAt || "",
    channels: {
      credit: sanitizeChannel(channels.credit),
      cash: sanitizeChannel(channels.cash),
    },
    maxPercent: MAX_COMMISSION_PERCENT,
    // Tier ranks that don't exist in the master ranking config (best-effort;
    // surfaced so the backoffice can flag a mis-typed rank name).
    unknownRanks: await unknownTierRanks(siteId, sanitizeTiers(v.tiers)),
  };
}

// Compare configured commission tier ranks against the master ranking tiers.
// Returns the list of tier ranks that don't match any master tier name.
async function unknownTierRanks(siteId, tiers) {
  if (!Array.isArray(tiers) || !tiers.length) return [];
  try {
    const ranking = require("./ranking.service");
    const master = await ranking.getTiers(siteId);
    const names = new Set((master || []).map((t) => String(t.name || "").toLowerCase().trim()));
    return tiers
      .filter((t) => t.enabled && !names.has(String(t.rank || "").toLowerCase().trim()))
      .map((t) => t.rank);
  } catch (_e) {
    return [];
  }
}

// Resolve a member's ranking tier % from the tiers[] table. Returns the tier's
// percent if the member's rank matches an enabled tier, else null (fall back to flat).
function tierPercentFor(cfg, memberRank) {
  if (!cfg.useTiers || !Array.isArray(cfg.tiers) || !cfg.tiers.length) return null;
  const rank = String(memberRank || "").toLowerCase().trim();
  if (!rank) return null;
  const hit = cfg.tiers.find((t) => t.enabled && String(t.rank).toLowerCase().trim() === rank);
  return hit ? { percent: hit.percent, dailyLimit: hit.dailyLimit, rank: hit.rank } : null;
}

// The ids of members this referrer brought in (their downline).
async function downlineIds(siteId, referrerId) {
  const rows = await prisma.referral.findMany({
    where: { siteId, referrerId },
    select: { referredId: true },
  });
  return rows.map((r) => r.referredId);
}

// Base amount for commission over [start, end): sum of downline turnover
// (betAmount) or net loss (negative profit) from bet history.
async function baseAmountFor(siteId, ids, basis, start, end) {
  if (!ids.length) return toDecimal(0);
  let total = toDecimal(0);
  try {
    if (basis === "loss") {
      const rows = await prisma.gameBetHistoryMock.findMany({
        where: { siteId, userId: { in: ids }, playedAt: { gte: start, lt: end } },
        select: { profitAmount: true },
      });
      for (const r of rows) {
        const p = toDecimal(r.profitAmount || 0);
        if (p.lt(0)) total = total.plus(p.negated());
      }
    } else {
      const agg = await prisma.gameBetHistoryMock.aggregate({
        where: { siteId, userId: { in: ids }, playedAt: { gte: start, lt: end } },
        _sum: { betAmount: true },
      });
      total = toDecimal(agg._sum.betAmount || 0);
    }
  } catch (_e) { /* no bet history */ }
  return total;
}

function computeCommission(cfg, base, overridePercent) {
  const baseNum = Number(base.toFixed(2));
  // If a ranking tier % applies use it; else fall back to the flat commissionPercent.
  const pct = clampPercent((overridePercent != null && overridePercent >= 0) ? overridePercent : cfg.commissionPercent);
  let commission = pct > 0 ? Number((baseNum * pct / 100).toFixed(2)) : 0;
  if (cfg.maxPayout > 0 && commission > cfg.maxPayout) commission = cfg.maxPayout;
  const eligible = commission >= cfg.minPayout && commission > 0;
  return { baseNum, commission, eligible, appliedPercent: pct };
}

// Resolve the member's ranking tier name -> tier % override (or null).
async function tierOverrideFor(cfg, siteId, userId) {
  if (!cfg.useTiers) return null;
  try {
    const ranking = require("./ranking.service");
    const r = await ranking.getMemberRanking(userId, siteId);
    const rankName = r && r.currentTier ? r.currentTier.name : null;
    return tierPercentFor(cfg, rankName);
  } catch (_e) {
    return null;
  }
}

async function getStatus({ siteId, userId }) {
  const cfg = await getConfig(siteId);
  const { start, end, key } = currentPeriod(cfg.periodType);
  const ids = await downlineIds(siteId, userId);
  const base = await baseAmountFor(siteId, ids, cfg.basis, start, end);
  const tier = await tierOverrideFor(cfg, siteId, userId);
  const { baseNum, commission, eligible, appliedPercent } = computeCommission(cfg, base, tier ? tier.percent : null);
  const existing = await prisma.commissionClaim.findUnique({
    where: { userId_periodType_periodKey: { userId, periodType: cfg.periodType, periodKey: key } },
  });
  return {
    enabled: cfg.enabled,
    name: cfg.name,
    basis: cfg.basis,
    periodType: cfg.periodType,
    periodKey: key,
    commissionPercent: appliedPercent,
    tierRank: tier ? tier.rank : null,
    minPayout: cfg.minPayout,
    bonusType: cfg.bonusType,
    rules: cfg.rules,
    downlineCount: ids.length,
    base: baseNum,
    commission,
    eligible: eligible && !existing,
    claimed: Boolean(existing),
    claimedAmount: existing ? toDecimal(existing.commissionAmount).toFixed(2) : null,
  };
}

async function claim({ siteId, userId }) {
  // Site-level feature flag (operator can disable commission per-site).
  if (!(await activityConfig.isFeatureEnabled(siteId, "commission"))) {
    const e = new Error("ระบบคอมมิชชั่นปิดใช้งานอยู่");
    e.statusCode = 403; throw e;
  }
  const cfg = await getConfig(siteId);
  if (!cfg.enabled) {
    const e = new Error("ระบบคอมมิชชั่นปิดใช้งานอยู่");
    e.statusCode = 403; throw e;
  }
  const { start, end, key } = currentPeriod(cfg.periodType);

  return prisma.$transaction(async (tx) => {
    const existing = await tx.commissionClaim.findUnique({
      where: { userId_periodType_periodKey: { userId, periodType: cfg.periodType, periodKey: key } },
    });
    if (existing) {
      const e = new Error("รับคอมมิชชั่นของรอบนี้ไปแล้ว");
      e.statusCode = 409; throw e;
    }
    const rows = await tx.referral.findMany({ where: { siteId, referrerId: userId }, select: { referredId: true } });
    const ids = rows.map((r) => r.referredId);
    const base = await baseAmountFor(siteId, ids, cfg.basis, start, end);
    const tier = await tierOverrideFor(cfg, siteId, userId);
    const { baseNum, commission, eligible, appliedPercent } = computeCommission(cfg, base, tier ? tier.percent : null);
    // Enforce per-tier "จำนวนครั้งที่รับได้ต่อวัน" (daily claim limit) when configured.
    if (tier && tier.dailyLimit > 0) {
      const dayStart = new Date();
      dayStart.setHours(0, 0, 0, 0);
      const todayClaims = await tx.commissionClaim.count({
        where: { siteId, userId, createdAt: { gte: dayStart } },
      });
      if (todayClaims >= tier.dailyLimit) {
        const e = new Error(`รับคอมมิชชั่นครบจำนวนครั้งต่อวันแล้ว (${tier.dailyLimit} ครั้ง)`);
        e.statusCode = 429; throw e;
      }
    }
    if (!eligible || commission <= 0) {
      const e = new Error(`คอมมิชชั่นยังไม่ถึงขั้นต่ำ (${cfg.minPayout} บาท)`);
      e.statusCode = 400; throw e;
    }

    if (cfg.bonusType === "point") {
      const user = await tx.user.findUnique({ where: { id: userId } });
      const before = toDecimal(user.points);
      const after = before.plus(toDecimal(commission));
      await tx.user.update({ where: { id: userId }, data: { points: after } });
      await tx.pointLedger.create({
        data: {
          userId, siteId, before, amount: toDecimal(commission), after,
          reason: "commission", referenceType: "commission", referenceId: key,
          createdByType: "system", createdById: null,
        },
      });
    } else {
      const walletService = require("./wallet.service");
      await walletService.createWalletMovement({
        tx, userId, siteId, type: "commission", amount: commission,
        referenceType: "commission", referenceId: key,
        createdByType: "system", createdById: null,
        note: `Commission ${cfg.periodType} ${key} (${ids.length} downline)`,
      });
    }

    const record = await tx.commissionClaim.create({
      data: {
        siteId, userId, periodType: cfg.periodType, periodKey: key,
        basis: cfg.basis,
        baseAmount: toDecimal(baseNum).toFixed(2),
        commissionPercent: toDecimal(appliedPercent).toFixed(4),
        commissionAmount: toDecimal(commission).toFixed(2),
        downlineCount: ids.length,
        bonusType: cfg.bonusType, status: "claimed",
      },
    });
    return { claimed: true, commission, base: baseNum, bonusType: cfg.bonusType, periodKey: key, id: record.id };
  });
}

function maskName(user) {
  if (!user) return "-";
  const s = String(user.username || user.phone || user.id || "");
  if (s.length <= 4) return s;
  return s.slice(0, 3) + "***" + s.slice(-2);
}

async function listAdminClaims({ siteId, query = {} }) {
  const take = Math.min(Number(query.limit || 100), 200);
  const rows = await prisma.commissionClaim.findMany({
    where: { siteId },
    include: { user: { select: { username: true, phone: true } } },
    orderBy: { createdAt: "desc" },
    take,
  });
  let totalPaid = toDecimal(0);
  for (const r of rows) totalPaid = totalPaid.plus(toDecimal(r.commissionAmount));
  return {
    summary: { total: rows.length, totalPaid: totalPaid.toFixed(2) },
    rows: rows.map((r) => ({
      id: r.id,
      member: maskName(r.user),
      periodType: r.periodType,
      periodKey: r.periodKey,
      basis: r.basis,
      base: toDecimal(r.baseAmount).toFixed(2),
      commissionPercent: toDecimal(r.commissionPercent).toFixed(2),
      commission: toDecimal(r.commissionAmount).toFixed(2),
      downlineCount: r.downlineCount,
      bonusType: r.bonusType,
      createdAt: r.createdAt,
    })),
  };
}

module.exports = { getConfig, getStatus, claim, listAdminClaims };
