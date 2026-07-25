"use strict";

const { Prisma } = require("@prisma/client");
const prisma = require("../config/prisma");
const { createWalletMovement } = require("./wallet.service");

// Point shop. Members redeem catalog items using points. Credit/diamond rewards
// pay out to the wallet/points; item rewards are recorded as fulfilled.

async function listItems(siteId, { includeInactive = false } = {}) {
  return prisma.shopItem.findMany({
    where: { siteId, ...(includeInactive ? {} : { status: "active" }) },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  });
}

// Admin: redemption history (who redeemed what, with points spent + reward).
async function listRedemptions(siteId, { limit = 100 } = {}) {
  const take = Math.min(Math.max(Number(limit) || 100, 1), 500);
  const rows = await prisma.shopRedemption.findMany({
    where: { siteId },
    orderBy: { createdAt: "desc" },
    take,
    include: {
      user: { select: { username: true, phone: true } },
      shopItem: { select: { name: true } },
    },
  });
  return {
    summary: { count: rows.length },
    rows: rows.map((r) => ({
      id: r.id,
      member: r.user ? (r.user.username || r.user.phone || "-") : "-",
      itemName: r.shopItem ? r.shopItem.name : "-",
      pricePoints: r.pricePoints,
      rewardType: r.rewardType,
      rewardValue: r.rewardValue,
      status: r.status,
      createdAt: r.createdAt,
    })),
  };
}

async function redeem(userId, siteId, shopItemId) {
  return prisma.$transaction(async (tx) => {
    const item = await tx.shopItem.findFirst({ where: { id: shopItemId, siteId } });
    if (!item || item.status !== "active") {
      const error = new Error("ไม่พบสินค้า หรือสินค้าปิดอยู่");
      error.statusCode = 404;
      throw error;
    }
    if (item.stock === 0) {
      const error = new Error("สินค้าหมด");
      error.statusCode = 409;
      throw error;
    }

    const user = await tx.user.findFirst({ where: { id: userId, siteId } });
    if (!user) {
      const error = new Error("Member not found");
      error.statusCode = 404;
      throw error;
    }

    const before = new Prisma.Decimal(user.points);
    const price = new Prisma.Decimal(item.pricePoints);
    if (before.lt(price)) {
      const error = new Error("แต้มไม่พอสำหรับแลกสินค้านี้");
      error.statusCode = 400;
      throw error;
    }
    const after = before.minus(price);

    // Deduct points.
    await tx.user.update({ where: { id: userId }, data: { points: after } });
    await tx.pointLedger.create({
      data: {
        userId,
        siteId,
        before,
        amount: price.negated(),
        after,
        reason: `แลกสินค้า: ${item.name}`,
        referenceType: "shop_redeem",
        referenceId: item.id,
        createdByType: "system",
        createdById: null,
      },
    });

    // Decrement stock if limited.
    if (item.stock > 0) {
      await tx.shopItem.update({ where: { id: item.id }, data: { stock: item.stock - 1 } });
    }

    const redemption = await tx.shopRedemption.create({
      data: {
        siteId,
        userId,
        shopItemId: item.id,
        pricePoints: item.pricePoints,
        rewardType: item.rewardType,
        rewardValue: item.rewardValue,
        status: "fulfilled",
      },
    });

    // Pay out credit rewards to the wallet.
    let walletBalance = null;
    if (item.rewardType === "credit" && Number(item.rewardValue) > 0) {
      const movement = await createWalletMovement({
        tx,
        userId,
        siteId,
        type: "bonus",
        amount: item.rewardValue,
        referenceType: "shop_reward",
        referenceId: redemption.id,
        createdByType: "system",
        createdById: null,
        note: `รางวัลจากร้านค้า: ${item.name}`,
        transactionPrefix: "SHOP",
      });
      walletBalance = movement.wallet.balance;
    }

    return {
      redeemed: true,
      item: { id: item.id, name: item.name, rewardType: item.rewardType, rewardValue: item.rewardValue },
      pointsBalance: after,
      walletBalance,
    };
  });
}

// Admin CRUD
async function createItem(siteId, data) {
  return prisma.shopItem.create({
    data: {
      siteId,
      name: data.name,
      description: data.description || null,
      pricePoints: Number(data.pricePoints) || 0,
      rewardType: data.rewardType || "credit",
      rewardValue: new Prisma.Decimal(Number(data.rewardValue) || 0),
      stock: data.stock === undefined ? -1 : Number(data.stock),
      status: data.status || "active",
      sortOrder: Number(data.sortOrder) || 0,
    },
  });
}

async function updateItem(siteId, id, data) {
  const existing = await prisma.shopItem.findFirst({ where: { id, siteId } });
  if (!existing) {
    const error = new Error("ไม่พบสินค้า");
    error.statusCode = 404;
    throw error;
  }
  const patch = {};
  if (data.name !== undefined) patch.name = data.name;
  if (data.description !== undefined) patch.description = data.description;
  if (data.pricePoints !== undefined) patch.pricePoints = Number(data.pricePoints);
  if (data.rewardType !== undefined) patch.rewardType = data.rewardType;
  if (data.rewardValue !== undefined) patch.rewardValue = new Prisma.Decimal(Number(data.rewardValue) || 0);
  if (data.stock !== undefined) patch.stock = Number(data.stock);
  if (data.status !== undefined) patch.status = data.status;
  if (data.sortOrder !== undefined) patch.sortOrder = Number(data.sortOrder);
  return prisma.shopItem.update({ where: { id }, data: patch });
}

module.exports = { listItems, redeem, createItem, updateItem, listRedemptions };
