"use strict";

const prisma = require("../config/prisma");
const activityConfig = require("./activityConfig.service");
const { toDecimal } = require("../utils/money");

// Loss rebate (คืนยอดเสีย).
// A member claims back rebatePercent of their NET LOSS over a period. Net loss
// is the sum of negative profitAmount from game bet history within the period.
// One claim per member per period (idempotent via RebateClaim unique index).

async function getConfig(siteId) {
  const row = await activityConfig.get(siteId, "loss_rebate");
  const v = row.value || {};
  const periodType = ["daily", "weekly", "monthly"].includes(v.periodType) ? v.periodType : "daily";
  return {
    enabled: row.enabled !== false,
    name: v.name || "คืนยอดเสีย",
    periodType,
    rebatePercent: Number(v.rebatePercent || 0),
    minLoss: Number(v.minLoss || 0),
    maxRebate: Number(v.maxRebate || 0),
    bonusType: v.bonusType === "point" ? "point" : "credit",
    rules: v.rules || "",
  };
}

// Compute the [start, end) window and a stable periodKey for the current period.
function currentPeriod(periodType, now = new Date()) {
  const d = new Date(now);
  if (periodType === "monthly") {
    const start = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
    const end = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1));
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    return { start, end, key };
  }
  if (periodType === "weekly") {
    // ISO-ish week starting Monday (UTC).
    const day = (d.getUTCDay() + 6) % 7; // 0 = Monday
    const start = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day));
    const end = new Date(start.getTime() + 7 * 24 * 60 * 60 * 1000);
    // Week number for the key.
    const jan1 = new Date(Date.UTC(start.getUTCFullYear(), 0, 1));
    const week = Math.ceil(((start - jan1) / 86400000 + 1) / 7);
    const key = `${start.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
    return { start, end, key };
  }
  // daily
  const start = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  const key = `${start.getUTCFullYear()}-${String(start.getUTCMonth() + 1).padStart(2, "0")}-${String(start.getUTCDate()).padStart(2, "0")}`;
  return { start, end, key };
}

// Net loss for a member in [start, end): sum of negative profitAmount (as a
// positive loss number). profitAmount = win - bet, so loss = -sum(profit<0).
async function netLossFor(userId, siteId, start, end) {
  let loss = toDecimal(0);
  try {
    const rows = await prisma.gameBetHistoryMock.findMany({
      where: { userId, siteId, playedAt: { gte: start, lt: end } },
      select: { profitAmount: true },
    });
    for (const r of rows) {
      const p = toDecimal(r.profitAmount || 0);
      if (p.lt(0)) loss = loss.plus(p.negated());
    }
  } catch (_e) { /* no bet history */ }
  return loss;
}

function computeRebate(cfg, loss) {
  const lossNum = Number(loss.toFixed(2));
  const eligible = lossNum >= cfg.minLoss && cfg.rebatePercent > 0;
  let rebate = eligible ? Number((lossNum * cfg.rebatePercent / 100).toFixed(2)) : 0;
  if (cfg.maxRebate > 0 && rebate > cfg.maxRebate) rebate = cfg.maxRebate;
  return { lossNum, eligible, rebate };
}

// Member-facing status: current period loss, computed rebate, claimed?
async function getStatus({ siteId, userId }) {
  const cfg = await getConfig(siteId);
  const { start, end, key } = currentPeriod(cfg.periodType);
  const loss = await netLossFor(userId, siteId, start, end);
  const { lossNum, eligible, rebate } = computeRebate(cfg, loss);
  const existing = await prisma.rebateClaim.findUnique({
    where: { userId_periodType_periodKey: { userId, periodType: cfg.periodType, periodKey: key } },
  });
  return {
    enabled: cfg.enabled,
    name: cfg.name,
    periodType: cfg.periodType,
    periodKey: key,
    rebatePercent: cfg.rebatePercent,
    minLoss: cfg.minLoss,
    maxRebate: cfg.maxRebate,
    bonusType: cfg.bonusType,
    rules: cfg.rules,
    loss: lossNum,
    rebate,
    eligible: eligible && !existing,
    claimed: Boolean(existing),
    claimedAmount: existing ? toDecimal(existing.rebateAmount).toFixed(2) : null,
  };
}

// Member-facing: claim the current period rebate (idempotent + atomic).
async function claim({ siteId, userId, req = null }) {
  // Site-level feature flag (operator can disable cashback/loss-rebate per-site).
  if (!(await activityConfig.isFeatureEnabled(siteId, "cashback"))) {
    const e = new Error("ระบบคืนยอดเสียปิดใช้งานอยู่");
    e.statusCode = 403; throw e;
  }
  const cfg = await getConfig(siteId);
  if (!cfg.enabled) {
    const e = new Error("ระบบคืนยอดเสียปิดใช้งานอยู่");
    e.statusCode = 403; throw e;
  }
  const { start, end, key } = currentPeriod(cfg.periodType);

  return prisma.$transaction(async (tx) => {
    const existing = await tx.rebateClaim.findUnique({
      where: { userId_periodType_periodKey: { userId, periodType: cfg.periodType, periodKey: key } },
    });
    if (existing) {
      const e = new Error("รับคืนยอดเสียของรอบนี้ไปแล้ว");
      e.statusCode = 409; throw e;
    }
    const loss = await netLossFor(userId, siteId, start, end);
    const { lossNum, eligible, rebate } = computeRebate(cfg, loss);
    if (!eligible || rebate <= 0) {
      const e = new Error(`ยอดเสียยังไม่ถึงเกณฑ์ขั้นต่ำ (${cfg.minLoss} บาท)`);
      e.statusCode = 400; throw e;
    }

    // Pay the member.
    if (cfg.bonusType === "point") {
      const user = await tx.user.findUnique({ where: { id: userId } });
      const before = toDecimal(user.points);
      const after = before.plus(toDecimal(rebate));
      await tx.user.update({ where: { id: userId }, data: { points: after } });
      await tx.pointLedger.create({
        data: {
          userId, siteId, before, amount: toDecimal(rebate), after,
          reason: "loss_rebate", referenceType: "rebate", referenceId: key,
          createdByType: "system", createdById: null,
        },
      });
    } else {
      const walletService = require("./wallet.service");
      await walletService.createWalletMovement({
        tx, userId, siteId, type: "cashback", amount: rebate,
        referenceType: "rebate", referenceId: key,
        createdByType: "system", createdById: null,
        note: `Loss rebate ${cfg.periodType} ${key}`,
      });
    }

    const record = await tx.rebateClaim.create({
      data: {
        siteId, userId, periodType: cfg.periodType, periodKey: key,
        lossAmount: toDecimal(lossNum).toFixed(2),
        rebatePercent: toDecimal(cfg.rebatePercent).toFixed(4),
        rebateAmount: toDecimal(rebate).toFixed(2),
        bonusType: cfg.bonusType, status: "claimed",
      },
    });
    return {
      claimed: true, rebate, loss: lossNum, bonusType: cfg.bonusType,
      periodKey: key, id: record.id,
    };
  });
}

function maskName(user) {
  if (!user) return "-";
  const s = String(user.username || user.phone || user.id || "");
  if (s.length <= 4) return s;
  return s.slice(0, 3) + "***" + s.slice(-2);
}

// Admin-facing: list rebate claims + summary.
async function listAdminClaims({ siteId, query = {} }) {
  const take = Math.min(Number(query.limit || 100), 200);
  const rows = await prisma.rebateClaim.findMany({
    where: { siteId },
    include: { user: { select: { username: true, phone: true } } },
    orderBy: { createdAt: "desc" },
    take,
  });
  let totalPaid = toDecimal(0);
  for (const r of rows) totalPaid = totalPaid.plus(toDecimal(r.rebateAmount));
  return {
    summary: { total: rows.length, totalPaid: totalPaid.toFixed(2) },
    rows: rows.map((r) => ({
      id: r.id,
      member: maskName(r.user),
      periodType: r.periodType,
      periodKey: r.periodKey,
      loss: toDecimal(r.lossAmount).toFixed(2),
      rebatePercent: toDecimal(r.rebatePercent).toFixed(2),
      rebate: toDecimal(r.rebateAmount).toFixed(2),
      bonusType: r.bonusType,
      createdAt: r.createdAt,
    })),
  };
}

module.exports = {
  getConfig,
  currentPeriod,
  getStatus,
  claim,
  listAdminClaims,
};
