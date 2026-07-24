"use strict";

const prisma = require("../config/prisma");
const { toDecimal } = require("../utils/money");

// Tournament (ทัวร์นาเมนต์). Leaderboard by turnover (betAmount) or win
// (winAmount) accumulated within [startAt, endAt]. Rank-range prizes; members
// claim once after the tournament ends.

function maskName(user) {
  if (!user) return "-";
  const s = String(user.username || user.phone || user.id || "");
  if (s.length <= 4) return s;
  return s.slice(0, 3) + "***" + s.slice(-2);
}

// Aggregate scores for a tournament window, ranked desc. Returns [{userId,score}].
async function leaderboardRows(t, limit) {
  const field = t.metric === "win" ? "winAmount" : "betAmount";
  let grouped = [];
  try {
    grouped = await prisma.gameBetHistoryMock.groupBy({
      by: ["userId"],
      where: { siteId: t.siteId, playedAt: { gte: t.startAt, lt: t.endAt } },
      _sum: { [field]: true },
    });
  } catch (_e) { grouped = []; }
  const rows = grouped
    .map((g) => ({ userId: g.userId, score: Number(g._sum[field] || 0) }))
    .filter((r) => r.score >= Number(t.minAmount || 0) && r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.min(limit || t.maxRanks || 100, t.maxRanks || 100));
  return rows;
}

function rewardForRank(rewards, rank) {
  for (const r of rewards) {
    if (rank >= r.startRank && rank <= r.endRank) return r;
  }
  return null;
}

function publicTournament(t) {
  return {
    id: t.id,
    name: t.name,
    description: t.description || "",
    metric: t.metric,
    metricLabel: t.metric === "win" ? "ยอดชนะ" : "ยอดเล่น",
    minAmount: Number(t.minAmount || 0),
    startAt: t.startAt,
    endAt: t.endAt,
    status: t.status,
    ended: new Date(t.endAt).getTime() <= Date.now(),
    rewards: (t.rewards || [])
      .slice()
      .sort((a, b) => a.startRank - b.startRank)
      .map((r) => ({ startRank: r.startRank, endRank: r.endRank, rewardType: r.rewardType, amount: Number(r.amount) })),
  };
}

// ---- Member ----
async function listForMember({ siteId, userId, query = {} }) {
  const now = new Date();
  const where = { siteId };
  if (query.active === "1") { where.status = "active"; where.endAt = { gt: now }; }
  const tournaments = await prisma.tournament.findMany({
    where: where.endAt || where.status ? where : { siteId, OR: [{ status: "active" }, { endAt: { gt: new Date(now.getTime() - 30 * 86400000) } }] },
    include: { rewards: true },
    orderBy: [{ status: "asc" }, { endAt: "desc" }],
    take: 20,
  });
  const out = [];
  for (const t of tournaments) {
    const rows = await leaderboardRows(t, 20);
    const myIndex = rows.findIndex((r) => r.userId === userId);
    const claim = await prisma.tournamentClaim.findUnique({
      where: { tournamentId_userId: { tournamentId: t.id, userId } },
    });
    const userIds = rows.map((r) => r.userId);
    const users = userIds.length
      ? await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, username: true, phone: true } })
      : [];
    const userMap = {};
    for (const u of users) userMap[u.id] = u;
    const pub = publicTournament(t);
    const myRank = myIndex >= 0 ? myIndex + 1 : null;
    const myReward = myRank ? rewardForRank(pub.rewards, myRank) : null;
    out.push({
      ...pub,
      leaderboard: rows.map((r, i) => ({
        rank: i + 1,
        name: userMap[r.userId] ? maskName(userMap[r.userId]) : "-",
        score: r.score,
        isMe: r.userId === userId,
      })),
      myRank,
      myScore: myIndex >= 0 ? rows[myIndex].score : 0,
      myReward: myReward ? { rewardType: myReward.rewardType, amount: myReward.amount } : null,
      claimable: Boolean(pub.ended && myReward && !claim),
      claimed: Boolean(claim),
      claimedAmount: claim ? Number(claim.amount) : null,
    });
  }
  return out;
}

async function claim({ siteId, userId, tournamentId }) {
  return prisma.$transaction(async (tx) => {
    const t = await tx.tournament.findFirst({ where: { id: tournamentId, siteId }, include: { rewards: true } });
    if (!t) { const e = new Error("ไม่พบทัวร์นาเมนต์"); e.statusCode = 404; throw e; }
    if (new Date(t.endAt).getTime() > Date.now()) { const e = new Error("ทัวร์นาเมนต์ยังไม่จบ"); e.statusCode = 400; throw e; }
    const existing = await tx.tournamentClaim.findUnique({ where: { tournamentId_userId: { tournamentId: t.id, userId } } });
    if (existing) { const e = new Error("รับรางวัลทัวร์นาเมนต์นี้ไปแล้ว"); e.statusCode = 409; throw e; }

    const rows = await leaderboardRows(t, t.maxRanks || 100);
    const idx = rows.findIndex((r) => r.userId === userId);
    if (idx < 0) { const e = new Error("คุณไม่ติดอันดับในทัวร์นาเมนต์นี้"); e.statusCode = 400; throw e; }
    const rank = idx + 1;
    const reward = rewardForRank(t.rewards, rank);
    if (!reward || Number(reward.amount) <= 0) { const e = new Error("อันดับของคุณไม่มีรางวัล"); e.statusCode = 400; throw e; }

    const amount = Number(reward.amount);
    const rewardType = reward.rewardType === "point" ? "point" : "credit";
    if (rewardType === "point") {
      const user = await tx.user.findUnique({ where: { id: userId } });
      const before = toDecimal(user.points);
      const after = before.plus(toDecimal(amount));
      await tx.user.update({ where: { id: userId }, data: { points: after } });
      await tx.pointLedger.create({
        data: {
          userId, siteId, before, amount: toDecimal(amount), after,
          reason: "tournament_prize", referenceType: "tournament", referenceId: t.id,
          createdByType: "system", createdById: null,
        },
      });
    } else {
      const walletService = require("./wallet.service");
      await walletService.createWalletMovement({
        tx, userId, siteId, type: "bonus", amount,
        referenceType: "tournament", referenceId: t.id,
        createdByType: "system", createdById: null,
        note: `Tournament prize rank ${rank} (${t.name})`,
      });
    }

    const record = await tx.tournamentClaim.create({
      data: {
        siteId, tournamentId: t.id, userId, rank,
        score: toDecimal(rows[idx].score).toFixed(2),
        rewardType, amount: toDecimal(amount).toFixed(2),
      },
    });
    return { claimed: true, rank, amount, rewardType, id: record.id };
  });
}

// ---- Admin ----
function adminReward(r) {
  return { id: r.id, startRank: r.startRank, endRank: r.endRank, rewardType: r.rewardType, amount: Number(r.amount) };
}
function adminTournament(t) {
  return {
    id: t.id, name: t.name, description: t.description || "", metric: t.metric,
    minAmount: Number(t.minAmount || 0), startAt: t.startAt, endAt: t.endAt,
    status: t.status, maxRanks: t.maxRanks,
    rewards: (t.rewards || []).slice().sort((a, b) => a.startRank - b.startRank).map(adminReward),
    createdAt: t.createdAt, updatedAt: t.updatedAt,
  };
}

async function listAdmin({ siteId }) {
  const rows = await prisma.tournament.findMany({
    where: { siteId }, include: { rewards: true }, orderBy: { createdAt: "desc" }, take: 100,
  });
  const active = rows.filter((t) => t.status === "active" && new Date(t.endAt).getTime() > Date.now()).length;
  return { summary: { total: rows.length, active }, rows: rows.map(adminTournament) };
}

function parseRewards(input) {
  if (!Array.isArray(input)) return [];
  return input
    .map((r) => ({
      startRank: Math.max(1, Number(r.startRank) || 1),
      endRank: Math.max(1, Number(r.endRank) || Number(r.startRank) || 1),
      rewardType: r.rewardType === "point" ? "point" : "credit",
      amount: Math.max(0, Number(r.amount) || 0),
    }))
    .filter((r) => r.amount > 0);
}

function buildTournamentData(body) {
  const data = {};
  const name = String(body.name || "").trim();
  if (name) data.name = name.slice(0, 200);
  if (body.description !== undefined) data.description = body.description == null ? null : String(body.description).slice(0, 1000);
  if (body.metric !== undefined) data.metric = body.metric === "win" ? "win" : "turnover";
  if (body.minAmount !== undefined) data.minAmount = toDecimal(Math.max(0, Number(body.minAmount) || 0)).toFixed(2);
  if (body.startAt !== undefined) data.startAt = new Date(body.startAt);
  if (body.endAt !== undefined) data.endAt = new Date(body.endAt);
  if (body.status !== undefined) data.status = ["active", "ended", "draft"].includes(body.status) ? body.status : "active";
  if (body.maxRanks !== undefined) data.maxRanks = Math.max(1, Number(body.maxRanks) || 100);
  return data;
}

async function createTournament({ siteId, body }) {
  const data = buildTournamentData(body || {});
  if (!data.name) { const e = new Error("name is required"); e.statusCode = 400; throw e; }
  if (!data.startAt || !data.endAt) { const e = new Error("startAt/endAt required"); e.statusCode = 400; throw e; }
  if (data.startAt >= data.endAt) { const e = new Error("startAt must be before endAt"); e.statusCode = 400; throw e; }
  const rewards = parseRewards(body.rewards);
  const created = await prisma.tournament.create({
    data: { siteId, ...data, rewards: { create: rewards } },
    include: { rewards: true },
  });
  return adminTournament(created);
}

async function updateTournament({ siteId, id, body }) {
  const before = await prisma.tournament.findFirst({ where: { id, siteId } });
  if (!before) { const e = new Error("ไม่พบทัวร์นาเมนต์"); e.statusCode = 404; throw e; }
  const data = buildTournamentData(body || {});
  const start = data.startAt || before.startAt;
  const end = data.endAt || before.endAt;
  if (start >= end) { const e = new Error("startAt must be before endAt"); e.statusCode = 400; throw e; }
  // Replace rewards if provided.
  if (Array.isArray(body.rewards)) {
    await prisma.tournamentReward.deleteMany({ where: { tournamentId: id } });
    const rewards = parseRewards(body.rewards);
    if (rewards.length) await prisma.tournamentReward.createMany({ data: rewards.map((r) => ({ tournamentId: id, ...r })) });
  }
  const updated = await prisma.tournament.update({ where: { id: before.id }, data, include: { rewards: true } });
  return adminTournament(updated);
}

async function removeTournament({ siteId, id }) {
  const before = await prisma.tournament.findFirst({ where: { id, siteId } });
  if (!before) { const e = new Error("ไม่พบทัวร์นาเมนต์"); e.statusCode = 404; throw e; }
  await prisma.tournament.delete({ where: { id: before.id } });
  return { deleted: true, id };
}

module.exports = {
  listForMember,
  claim,
  listAdmin,
  createTournament,
  updateTournament,
  removeTournament,
};
