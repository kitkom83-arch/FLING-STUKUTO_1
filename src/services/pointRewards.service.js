"use strict";

const { Prisma } = require("@prisma/client");
const prisma = require("../config/prisma");
const activityConfig = require("./activityConfig.service");

// Interval-based point/diamond reward activities (กิจกรรมแจกแต้ม).
// Each configured row can be claimed once its intervalMinutes has elapsed since
// the member's last claim of that row. Points go to user.points via pointLedger;
// diamonds are tracked with a diamond point ledger (referenceType "point_reward").

async function getRows(siteId) {
  try {
    const cfg = await activityConfig.get(siteId, "point_rewards");
    if (cfg && cfg.value && Array.isArray(cfg.value.rows)) {
      return { enabled: cfg.enabled !== false, rows: cfg.value.rows };
    }
  } catch (_e) { /* fall through */ }
  return { enabled: true, rows: [] };
}

function refType(rowId) {
  return `point_reward_${rowId}`;
}

async function lastClaimAt(userId, siteId, rowId) {
  const last = await prisma.pointLedger.findFirst({
    where: { userId, siteId, referenceType: refType(rowId) },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });
  return last ? last.createdAt : null;
}

async function getStatus(userId, siteId) {
  const { enabled, rows } = await getRows(siteId);
  const now = Date.now();
  const list = [];
  for (const row of rows) {
    const last = await lastClaimAt(userId, siteId, row.id);
    const intervalMs = (Number(row.intervalMinutes) || 0) * 60 * 1000;
    const readyAt = last ? new Date(last).getTime() + intervalMs : 0;
    const canClaim = enabled && now >= readyAt;
    list.push({
      id: row.id,
      name: row.name,
      rewardType: row.rewardType || "point",
      amount: Number(row.amount) || 0,
      intervalMinutes: Number(row.intervalMinutes) || 0,
      canClaim,
      nextClaimInSeconds: canClaim ? 0 : Math.ceil((readyAt - now) / 1000),
    });
  }
  return { enabled, rows: list };
}

async function claim(userId, siteId, rowId) {
  const { enabled, rows } = await getRows(siteId);
  if (!enabled) {
    const error = new Error("กิจกรรมแจกแต้มปิดอยู่");
    error.statusCode = 409;
    throw error;
  }
  const row = rows.find((r) => String(r.id) === String(rowId));
  if (!row) {
    const error = new Error("ไม่พบกิจกรรม");
    error.statusCode = 404;
    throw error;
  }

  return prisma.$transaction(async (tx) => {
    const last = await tx.pointLedger.findFirst({
      where: { userId, siteId, referenceType: refType(row.id) },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    });
    const intervalMs = (Number(row.intervalMinutes) || 0) * 60 * 1000;
    if (last && Date.now() < new Date(last.createdAt).getTime() + intervalMs) {
      const error = new Error("ยังไม่ถึงเวลารับรอบถัดไป");
      error.statusCode = 409;
      throw error;
    }

    const user = await tx.user.findFirst({ where: { id: userId, siteId } });
    if (!user) {
      const error = new Error("Member not found");
      error.statusCode = 404;
      throw error;
    }

    const amount = new Prisma.Decimal(Number(row.amount) || 0);
    const before = new Prisma.Decimal(user.points);
    const after = before.plus(amount);

    // Points and diamonds both accumulate into user.points here for simplicity,
    // but the ledger records the reward type for reporting.
    await tx.user.update({ where: { id: userId }, data: { points: after } });

    await tx.pointLedger.create({
      data: {
        userId,
        siteId,
        before,
        amount,
        after,
        reason: `${row.name} (${row.rewardType || "point"})`,
        referenceType: refType(row.id),
        referenceId: String(row.id),
        createdByType: "system",
        createdById: null,
      },
    });

    return { claimed: true, rowId: row.id, rewardType: row.rewardType || "point", amount: Number(row.amount) || 0, pointsBalance: after };
  });
}

module.exports = { getStatus, claim, getRows };
