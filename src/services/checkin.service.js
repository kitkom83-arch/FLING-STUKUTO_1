"use strict";

const { Prisma } = require("@prisma/client");
const prisma = require("../config/prisma");
const activityConfig = require("./activityConfig.service");
const { createWalletMovement } = require("./wallet.service");
const rankingActivity = require("./rankingActivity.service");

// Deposit-gated streak check-in (matches the blueprint backoffice settings).
// Rule: deposit >= minDeposit each qualifying day. Check-in requires a
// qualifying deposit that day. After `everyDays` consecutive check-ins the
// member receives `credit` THB into the wallet (with turnover/hold recorded).
// Limited to `monthlyLimit` completions per month.

const FALLBACK = {
  enabled: true,
  credit: 60,
  hold: 600,
  turn: 1,
  minDeposit: 100,
  everyDays: 4,
  monthlyLimit: 10,
};

async function getConfig(siteId) {
  try {
    const cfg = await activityConfig.get(siteId, "checkin");
    if (cfg && cfg.value) {
      return {
        enabled: cfg.enabled !== false && cfg.value.enabled !== false,
        credit: Number(cfg.value.credit) || FALLBACK.credit,
        hold: Number(cfg.value.hold) || FALLBACK.hold,
        turn: Number(cfg.value.turn) || FALLBACK.turn,
        minDeposit: Number(cfg.value.minDeposit) || FALLBACK.minDeposit,
        everyDays: Number(cfg.value.everyDays) || FALLBACK.everyDays,
        monthlyLimit: Number(cfg.value.monthlyLimit) || FALLBACK.monthlyLimit,
        name: cfg.value.name || "เช็คอินประจำวัน",
        rules: cfg.value.rules || "",
        games: Array.isArray(cfg.value.games) ? cfg.value.games : [],
      };
    }
  } catch (_e) { /* fall through */ }
  return { ...FALLBACK, name: "เช็คอินประจำวัน", rules: "", games: [] };
}

function todayStr() {
  const now = new Date();
  const bkk = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  return bkk.toISOString().slice(0, 10);
}

function dateStrOffset(days) {
  const now = new Date();
  const bkk = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  bkk.setUTCDate(bkk.getUTCDate() + days);
  return bkk.toISOString().slice(0, 10);
}

function bkkDayRange(dateStr) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const startUtc = new Date(Date.UTC(y, m - 1, d, 0, 0, 0) - 7 * 60 * 60 * 1000);
  const endUtc = new Date(Date.UTC(y, m - 1, d, 23, 59, 59, 999) - 7 * 60 * 60 * 1000);
  return { startUtc, endUtc };
}

function monthStartUtc() {
  const now = new Date();
  const bkk = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  return new Date(Date.UTC(bkk.getUTCFullYear(), bkk.getUTCMonth(), 1, 0, 0, 0) - 7 * 60 * 60 * 1000);
}

// Did the member make a qualifying deposit (approved, >= minDeposit) on a date?
async function hasQualifyingDeposit(tx, userId, siteId, dateStr, minDeposit) {
  const { startUtc, endUtc } = bkkDayRange(dateStr);
  const dep = await tx.depositTransaction.findFirst({
    where: {
      userId,
      siteId,
      status: "approved",
      amount: { gte: new Prisma.Decimal(minDeposit) },
      createdAt: { gte: startUtc, lte: endUtc },
    },
  });
  return Boolean(dep);
}

async function getStatus(userId, siteId) {
  const cfg = await getConfig(siteId);
  const today = todayStr();
  const yesterday = dateStrOffset(-1);

  const records = await prisma.checkinRecord.findMany({
    where: { userId, siteId },
    orderBy: { checkinDate: "desc" },
    take: 30,
  });

  const checkedToday = records.some((r) => r.checkinDate === today);
  const last = records[0];

  // Current streak position within the everyDays cycle.
  let currentDay = 1;
  if (last) {
    if (last.checkinDate === today) currentDay = last.dayIndex;
    else if (last.checkinDate === yesterday) currentDay = last.dayIndex >= cfg.everyDays ? 1 : last.dayIndex + 1;
    else currentDay = 1;
  }

  const qualifiedToday = await hasQualifyingDeposit(prisma, userId, siteId, today, cfg.minDeposit);
  const monthCompletions = await prisma.checkinRecord.count({
    where: { userId, siteId, dayIndex: cfg.everyDays, createdAt: { gte: monthStartUtc() } },
  });

  return {
    enabled: cfg.enabled,
    name: cfg.name,
    credit: cfg.credit,
    hold: cfg.hold,
    turn: cfg.turn,
    minDeposit: cfg.minDeposit,
    everyDays: cfg.everyDays,
    monthlyLimit: cfg.monthlyLimit,
    monthCompletions,
    rules: cfg.rules,
    games: cfg.games,
    today,
    checkedInToday: checkedToday,
    currentDay,
    qualifiedToday,
    canCheckInToday: cfg.enabled && qualifiedToday && !checkedToday && monthCompletions < cfg.monthlyLimit,
    recentHistory: records.slice(0, 10).map((r) => ({ date: r.checkinDate, day: r.dayIndex, rewardType: r.rewardType, rewardAmount: r.rewardAmount })),
  };
}

async function checkin(userId, siteId) {
  const cfg = await getConfig(siteId);
  if (!cfg.enabled) {
    const error = new Error("กิจกรรมเช็คอินปิดอยู่");
    error.statusCode = 409;
    throw error;
  }
  const today = todayStr();
  const yesterday = dateStrOffset(-1);

  const result = await prisma.$transaction(async (tx) => {
    const existing = await tx.checkinRecord.findUnique({
      where: { userId_checkinDate: { userId, checkinDate: today } },
    });
    if (existing) {
      const error = new Error("วันนี้เช็คอินไปแล้ว");
      error.statusCode = 409;
      throw error;
    }

    // Require a qualifying deposit today.
    const qualified = await hasQualifyingDeposit(tx, userId, siteId, today, cfg.minDeposit);
    if (!qualified) {
      const error = new Error(`ต้องฝากขั้นต่ำ ${cfg.minDeposit} บาทวันนี้ก่อนเช็คอิน`);
      error.statusCode = 400;
      throw error;
    }

    // Monthly completion limit.
    const monthCompletions = await tx.checkinRecord.count({
      where: { userId, siteId, dayIndex: cfg.everyDays, createdAt: { gte: monthStartUtc() } },
    });
    if (monthCompletions >= cfg.monthlyLimit) {
      const error = new Error("ครบจำนวนครั้งที่รับได้ต่อเดือนแล้ว");
      error.statusCode = 409;
      throw error;
    }

    const last = await tx.checkinRecord.findFirst({
      where: { userId, siteId },
      orderBy: { checkinDate: "desc" },
    });
    let dayIndex = 1;
    if (last && last.checkinDate === yesterday) {
      dayIndex = last.dayIndex >= cfg.everyDays ? 1 : last.dayIndex + 1;
    }

    const completed = dayIndex === cfg.everyDays;
    const rewardAmount = completed ? new Prisma.Decimal(cfg.credit) : new Prisma.Decimal(0);

    const record = await tx.checkinRecord.create({
      data: {
        siteId,
        userId,
        checkinDate: today,
        dayIndex,
        rewardType: completed ? "credit" : "streak",
        rewardAmount,
      },
    });

    let walletBalance = null;
    if (completed) {
      const movement = await createWalletMovement({
        tx,
        userId,
        siteId,
        type: "bonus",
        amount: cfg.credit,
        referenceType: "checkin_reward",
        referenceId: record.id,
        createdByType: "system",
        createdById: null,
        note: `เช็คอินครบ ${cfg.everyDays} วัน รับเครดิต ${cfg.credit} บาท`,
        transactionPrefix: "CKIN",
      });
      walletBalance = movement.wallet.balance;

      if (cfg.turn > 0) {
        await tx.turnoverRequirement.create({
          data: {
            userId,
            siteId,
            requiredAmount: new Prisma.Decimal(cfg.credit).mul(cfg.turn),
            currentAmount: new Prisma.Decimal(0),
            status: "active",
          },
        });
      }
    }

    return {
      checkedIn: true,
      day: dayIndex,
      completed,
      everyDays: cfg.everyDays,
      rewardCredit: completed ? cfg.credit : 0,
      walletBalance,
      recordId: record.id,
    };
  });

  // Ranking activity power: reward each successful daily check-in (best-effort,
  // never blocks the check-in flow).
  await rankingActivity.award(siteId, userId, "checkin", {
    refType: "checkin",
    refId: result.recordId,
    note: `เช็คอินวันที่ ${result.day}`,
  });

  return result;
}

// Admin: check-in history across all members.
async function listRecords(siteId, { limit = 100 } = {}) {
  const take = Math.min(Math.max(Number(limit) || 100, 1), 500);
  const rows = await prisma.checkinRecord.findMany({
    where: { siteId },
    orderBy: { createdAt: "desc" },
    take,
    include: { user: { select: { username: true, phone: true } } },
  });
  return {
    summary: { count: rows.length },
    rows: rows.map((r) => ({
      id: r.id,
      member: r.user ? (r.user.username || r.user.phone || "-") : "-",
      checkinDate: r.checkinDate,
      dayIndex: r.dayIndex,
      rewardType: r.rewardType,
      rewardAmount: r.rewardAmount,
      createdAt: r.createdAt,
    })),
  };
}

module.exports = { getStatus, checkin, getConfig, listRecords };
