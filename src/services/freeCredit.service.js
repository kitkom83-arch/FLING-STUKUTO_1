"use strict";

const prisma = require("../config/prisma");
const { createWalletMovement } = require("./wallet.service");
const activityConfig = require("./activityConfig.service");

// Daily free credit. Amount is read from the admin-managed ActivityConfig
// ("free_credit"). Uses the wallet ledger (referenceType "free_credit") as the
// claim record so no extra table is needed.
const FALLBACK_FREE_CREDIT = 5; // THB

async function getAmount(siteId) {
  try {
    const cfg = await activityConfig.get(siteId, "free_credit");
    const amt = cfg && cfg.value && Number(cfg.value.amount);
    if (Number.isFinite(amt) && amt > 0) return amt;
  } catch (_e) { /* fall through */ }
  return FALLBACK_FREE_CREDIT;
}

function bkkDayRange() {
  const now = new Date();
  const bkk = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  const y = bkk.getUTCFullYear();
  const m = bkk.getUTCMonth();
  const d = bkk.getUTCDate();
  // Convert Bangkok midnight back to UTC boundaries.
  const startUtc = new Date(Date.UTC(y, m, d, 0, 0, 0) - 7 * 60 * 60 * 1000);
  const endUtc = new Date(Date.UTC(y, m, d, 23, 59, 59, 999) - 7 * 60 * 60 * 1000);
  return { startUtc, endUtc };
}

async function getStatus(userId, siteId) {
  const { startUtc, endUtc } = bkkDayRange();
  const amount = await getAmount(siteId);
  const claimedToday = await prisma.walletLedger.findFirst({
    where: {
      userId,
      siteId,
      referenceType: "free_credit",
      createdAt: { gte: startUtc, lte: endUtc },
    },
  });
  return {
    amount,
    claimedToday: Boolean(claimedToday),
  };
}

async function claim(userId, siteId) {
  const { startUtc, endUtc } = bkkDayRange();
  const amount = await getAmount(siteId);

  return prisma.$transaction(async (tx) => {
    const existing = await tx.walletLedger.findFirst({
      where: {
        userId,
        siteId,
        referenceType: "free_credit",
        createdAt: { gte: startUtc, lte: endUtc },
      },
    });
    if (existing) {
      const error = new Error("วันนี้รับเครดิตฟรีไปแล้ว");
      error.statusCode = 409;
      throw error;
    }

    const movement = await createWalletMovement({
      tx,
      userId,
      siteId,
      type: "bonus",
      amount,
      referenceType: "free_credit",
      referenceId: `free_credit_${Date.now()}`,
      createdByType: "system",
      createdById: null,
      note: "Daily free credit",
      transactionPrefix: "FREE",
    });

    return {
      claimed: true,
      amount,
      walletBalance: movement.wallet.balance,
    };
  });
}

// Admin: free-credit claim history (derived from the wallet ledger).
async function listClaims(siteId, { limit = 100 } = {}) {
  const take = Math.min(Math.max(Number(limit) || 100, 1), 500);
  const rows = await prisma.walletLedger.findMany({
    where: { siteId, referenceType: "free_credit" },
    orderBy: { createdAt: "desc" },
    take,
    include: { user: { select: { username: true, phone: true } } },
  });
  return {
    summary: { count: rows.length },
    rows: rows.map((r) => ({
      id: r.id,
      member: r.user ? (r.user.username || r.user.phone || "-") : "-",
      amount: r.amount,
      note: r.note || "เครดิตฟรีรายวัน",
      createdAt: r.createdAt,
    })),
  };
}

// Admin: read/update the daily free-credit amount config.
async function getConfig(siteId) {
  const amount = await getAmount(siteId);
  let enabled = true;
  try {
    const cfg = await activityConfig.get(siteId, "free_credit");
    if (cfg && cfg.enabled === false) enabled = false;
  } catch (_e) { /* default enabled */ }
  return { amount, enabled };
}

async function setConfig(siteId, { amount, enabled }) {
  const value = {};
  if (amount !== undefined && amount !== null && amount !== "") {
    const n = Number(amount);
    if (!Number.isFinite(n) || n < 0) {
      const error = new Error("amount ต้องเป็นตัวเลข >= 0");
      error.statusCode = 400;
      throw error;
    }
    value.amount = n;
  }
  const payload = { value };
  if (enabled !== undefined) payload.enabled = Boolean(enabled);
  await activityConfig.set(siteId, "free_credit", payload);
  return getConfig(siteId);
}

module.exports = { getStatus, claim, getAmount, listClaims, getConfig, setConfig };
