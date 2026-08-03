"use strict";

const { Prisma } = require("@prisma/client");
const prisma = require("../config/prisma");
const { createWalletMovement } = require("./wallet.service");
const rankingActivity = require("./rankingActivity.service");

// Mystery box. Members spend points to open a box; a prize is picked using
// server-side weighted random (member cannot influence the result). Credit
// prizes pay to the wallet; diamond/point prizes go to user.points.

async function listBoxes(siteId, { includeInactive = false } = {}) {
  // Admin (includeInactive) sees active+inactive but NOT archived (deleted) boxes.
  const statusWhere = includeInactive ? { status: { not: "archived" } } : { status: "active" };
  return prisma.mysteryBox.findMany({
    where: { siteId, ...statusWhere },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  });
}

function pickPrize(prizes) {
  const list = Array.isArray(prizes) ? prizes : [];
  const total = list.reduce((sum, p) => sum + (Number(p.weight) || 0), 0);
  if (total <= 0) return list[0] || null;
  let roll = Math.random() * total;
  for (const p of list) {
    roll -= Number(p.weight) || 0;
    if (roll <= 0) return p;
  }
  return list[list.length - 1] || null;
}

async function open(userId, siteId, boxId) {
  const result = await prisma.$transaction(async (tx) => {
    const box = await tx.mysteryBox.findFirst({ where: { id: boxId, siteId } });
    if (!box || box.status !== "active") {
      const error = new Error("ไม่พบกล่องสุ่ม หรือปิดอยู่");
      error.statusCode = 404;
      throw error;
    }

    // Guard against a mis-configured 0-point box being farmed for free.
    if (!(Number(box.pricePoints) > 0)) {
      const error = new Error("กล่องนี้ยังไม่ได้ตั้งราคาแต้ม กรุณาติดต่อผู้ดูแล");
      error.statusCode = 400;
      error.code = "BOX_PRICE_UNSET";
      throw error;
    }

    const user = await tx.user.findFirst({ where: { id: userId, siteId } });
    if (!user) {
      const error = new Error("Member not found");
      error.statusCode = 404;
      throw error;
    }

    const before = new Prisma.Decimal(user.points);
    const price = new Prisma.Decimal(box.pricePoints);
    if (before.lt(price)) {
      const error = new Error("แต้มไม่พอสำหรับเปิดกล่องนี้");
      error.statusCode = 400;
      throw error;
    }

    // Deduct the box price in points.
    const afterCost = before.minus(price);
    await tx.user.update({ where: { id: userId }, data: { points: afterCost } });
    await tx.pointLedger.create({
      data: {
        userId, siteId, before, amount: price.negated(), after: afterCost,
        reason: `เปิดกล่องสุ่ม: ${box.name}`,
        referenceType: "box_open_cost", referenceId: box.id,
        createdByType: "system", createdById: null,
      },
    });

    const prize = pickPrize(box.prizes);
    if (!prize) {
      const error = new Error("กล่องนี้ไม่มีของรางวัล");
      error.statusCode = 409;
      throw error;
    }
    const rewardType = prize.rewardType || "point";
    const rewardValue = new Prisma.Decimal(Number(prize.rewardValue) || 0);

    const log = await tx.boxOpenLog.create({
      data: {
        siteId, userId, boxId: box.id, pricePoints: box.pricePoints,
        prizeLabel: prize.label || "รางวัล", rewardType, rewardValue,
      },
    });

    // Pay out the prize.
    let walletBalance = null;
    let pointsBalance = afterCost;
    if (rewardType === "credit" && rewardValue.gt(0)) {
      const movement = await createWalletMovement({
        tx, userId, siteId, type: "bonus", amount: rewardValue,
        referenceType: "box_reward", referenceId: log.id,
        createdByType: "system", createdById: null,
        note: `รางวัลกล่องสุ่ม: ${prize.label}`, transactionPrefix: "BOX",
      });
      walletBalance = movement.wallet.balance;
    } else if ((rewardType === "point" || rewardType === "diamond") && rewardValue.gt(0)) {
      const p2 = afterCost.plus(rewardValue);
      await tx.user.update({ where: { id: userId }, data: { points: p2 } });
      await tx.pointLedger.create({
        data: {
          userId, siteId, before: afterCost, amount: rewardValue, after: p2,
          reason: `รางวัลกล่องสุ่ม: ${prize.label}`,
          referenceType: "box_reward", referenceId: log.id,
          createdByType: "system", createdById: null,
        },
      });
      pointsBalance = p2;
    }

    return {
      opened: true,
      prize: { label: prize.label, rewardType, rewardValue: Number(prize.rewardValue) || 0 },
      pointsBalance,
      walletBalance,
      logId: log.id,
    };
  });

  // Ranking activity power: award points for opening a box (best-effort).
  await rankingActivity.award(siteId, userId, "box", {
    refType: "box",
    refId: result.logId,
    note: "เปิดกล่องสุ่ม",
  });

  return result;
}

// Admin CRUD
async function createBox(siteId, data) {
  return prisma.mysteryBox.create({
    data: {
      siteId,
      name: data.name,
      pricePoints: Number(data.pricePoints) || 0,
      prizes: Array.isArray(data.prizes) ? data.prizes : [],
      status: data.status || "active",
      sortOrder: Number(data.sortOrder) || 0,
    },
  });
}

async function updateBox(siteId, id, data) {
  const existing = await prisma.mysteryBox.findFirst({ where: { id, siteId } });
  if (!existing) {
    const error = new Error("ไม่พบกล่องสุ่ม");
    error.statusCode = 404;
    throw error;
  }
  const patch = {};
  if (data.name !== undefined) patch.name = data.name;
  if (data.pricePoints !== undefined) patch.pricePoints = Number(data.pricePoints);
  if (data.prizes !== undefined) patch.prizes = data.prizes;
  if (data.status !== undefined) patch.status = data.status;
  if (data.sortOrder !== undefined) patch.sortOrder = Number(data.sortOrder);
  return prisma.mysteryBox.update({ where: { id }, data: patch });
}

// Admin: box open history (who opened which box and what prize dropped).
async function listOpens(siteId, { limit = 100 } = {}) {
  const take = Math.min(Math.max(Number(limit) || 100, 1), 500);
  const rows = await prisma.boxOpenLog.findMany({
    where: { siteId },
    orderBy: { createdAt: "desc" },
    take,
    include: {
      user: { select: { username: true, phone: true } },
      box: { select: { name: true } },
    },
  });
  return {
    summary: { count: rows.length },
    rows: rows.map((r) => ({
      id: r.id,
      member: r.user ? (r.user.username || r.user.phone || "-") : "-",
      boxName: r.box ? r.box.name : "-",
      pricePoints: r.pricePoints,
      prizeLabel: r.prizeLabel,
      rewardType: r.rewardType,
      rewardValue: r.rewardValue,
      createdAt: r.createdAt,
    })),
  };
}

// Admin delete: hard-delete when the box has no open history; else archive it
// (status "archived") so past open logs remain intact.
async function deleteBox(siteId, id) {
  const existing = await prisma.mysteryBox.findFirst({ where: { id, siteId } });
  if (!existing) {
    const error = new Error("ไม่พบกล่องสุ่ม");
    error.statusCode = 404;
    throw error;
  }
  const used = await prisma.boxOpenLog.count({ where: { boxId: id } });
  if (used > 0) {
    await prisma.mysteryBox.update({ where: { id }, data: { status: "archived" } });
    return { deleted: false, archived: true, reason: "มีประวัติการเปิดแล้ว จึงเก็บเป็นประวัติ" };
  }
  await prisma.mysteryBox.delete({ where: { id } });
  return { deleted: true, archived: false };
}

module.exports = { listBoxes, open, createBox, updateBox, listOpens, deleteBox };
