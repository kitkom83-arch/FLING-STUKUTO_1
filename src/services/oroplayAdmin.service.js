"use strict";

/**
 * oroplayAdmin.service.js
 * -----------------------
 * Read/act helpers that power the admin "OroPlay" dashboard (a second control
 * panel over the real OroPlay agent, MAHA289). It reuses the SAME cached token +
 * client from oroplayLiveGame.service so we never mint a second token (OroPlay
 * rate-limits createtoken to 5 / 30s).
 *
 * Everything here is guarded by liveLaunchEnabled(): when OroPlay live mode is
 * off (mock/dev) each call returns a safe empty shape with { enabled:false } so
 * the dashboard renders without hitting the provider.
 */

const oroplayLive = require("./oroplayLiveGame.service");
const prisma = require("../config/prisma");
const { toDecimal } = require("../utils/money");

function enabled() {
  return oroplayLive.liveLaunchEnabled();
}

async function withToken(fn, fallback) {
  if (!enabled()) return Object.assign({ enabled: false }, fallback || {});
  let tok;
  try {
    tok = await oroplayLive.getSharedToken();
  } catch (_e) {
    oroplayLive.clearSharedToken();
    tok = await oroplayLive.getSharedToken(true).catch(() => null);
  }
  if (!tok) return Object.assign({ enabled: true, error: "token_failed" }, fallback || {});
  const client = oroplayLive.getSharedClient();
  return fn(client, tok);
}

// Read-only view of the current OroPlay agent config (credentials come from env
// and are masked). Editing real credentials must be done on the server (.env) —
// we never store/return secrets in the DB or over the wire.
function agentConfig() {
  const client = oroplayLive.getSharedClient();
  const c = (client && client.config) || {};
  return {
    enabled: enabled(),
    agentCode: c.agentCode || process.env.OROPLAY_AGENT_CODE || "MAHA289",
    baseUrl: c.baseUrl || process.env.OROPLAY_BASE_URL || "",
    currency: c.currency || process.env.OROPLAY_CURRENCY || "THB",
    mode: process.env.OROPLAY_MODE || "transfer",
    clientId: c.clientId || "***",       // already masked by the client
    clientSecret: c.clientSecret || "***", // already masked by the client
  };
}

// Agent (MAHA289) wallet balance — the top-line number on the dashboard.
async function agentBalance() {
  return withToken(async (client, tok) => {
    const r = await client.getAgentBalance(tok).catch((e) => ({ balance: "0.00", error: e && e.message }));
    return { enabled: true, balance: toDecimal(r.balance || "0.00").toFixed(2), error: r.error || null };
  }, { balance: "0.00" });
}

// All vendors (game studios) available to this agent.
async function vendors() {
  return withToken(async (client, tok) => {
    const r = await client.getVendorList(tok).catch((e) => ({ vendors: [], error: e && e.message }));
    return { enabled: true, vendors: r.vendors || [], error: r.error || null };
  }, { vendors: [] });
}

// Games inside one vendor.
async function games(vendorCode) {
  if (!String(vendorCode || "").trim()) {
    const e = new Error("vendorCode is required");
    e.statusCode = 400;
    throw e;
  }
  return withToken(async (client, tok) => {
    const r = await client.getGameList(tok, vendorCode).catch((e) => ({ games: [], error: e && e.message }));
    return { enabled: true, vendorCode, games: r.games || [], error: r.error || null };
  }, { vendorCode, games: [] });
}

// A single player's live balance parked in OroPlay (by userCode).
async function playerBalance(userCode) {
  if (!String(userCode || "").trim()) {
    const e = new Error("userCode is required");
    e.statusCode = 400;
    throw e;
  }
  return withToken(async (client, tok) => {
    const r = await client.getUserBalance(tok, { username: userCode }).catch((e) => ({ balance: "0.00", error: e && e.message }));
    return { enabled: true, userCode, balance: toDecimal(r.balance || "0.00").toFixed(2), error: r.error || null };
  }, { userCode, balance: "0.00" });
}

// Betting history for a player over a date window (for the Bet History + Stats
// pages). Returns raw rows plus rolled-up totals (bet/win/profit).
async function bettingHistory({ userCode, startDate, endDate, page, limit } = {}) {
  if (!String(userCode || "").trim()) {
    const e = new Error("userCode is required");
    e.statusCode = 400;
    throw e;
  }
  return withToken(async (client, tok) => {
    const r = await client
      .getBettingHistory(tok, { username: userCode }, { startDate, endDate, page, limit })
      .catch((e) => ({ history: [], error: e && e.message }));
    const rows = r.history || [];
    let bet = toDecimal("0.00");
    let win = toDecimal("0.00");
    for (const row of rows) {
      bet = bet.plus(toDecimal(row.betAmount || row.bet || "0.00"));
      win = win.plus(toDecimal(row.winAmount || row.win || "0.00"));
    }
    const profit = bet.minus(win); // house profit = bet - win
    return {
      enabled: true,
      userCode,
      rows,
      totals: {
        bet: bet.toFixed(2),
        win: win.toFixed(2),
        profit: profit.toFixed(2),
        count: rows.length,
      },
      nextStartDate: r.nextStartDate || null,
      error: r.error || null,
    };
  }, { userCode, rows: [], totals: { bet: "0.00", win: "0.00", profit: "0.00", count: 0 } });
}

// SYSTEM STATS (house profit) from OUR wallet ledger — no OroPlay round-trip, so
// it's fast and rate-limit-safe. Credit into the game (game_debit_mock) is what
// the members risked; credit returned (game_credit_mock) is what came back. The
// house's gross game result over a period = totalIntoGame - totalOutOfGame.
// (This is the money that left the members' wallets into games minus what they
// pulled back — i.e. net game losses = house profit, before provider share.)
async function systemStats({ siteId, startDate, endDate } = {}) {
  const where = { siteId };
  if (startDate || endDate) {
    where.createdAt = {};
    if (startDate) where.createdAt.gte = new Date(startDate);
    if (endDate) where.createdAt.lte = new Date(endDate);
  }
  const [intoAgg, outAgg, intoCount, outCount] = await Promise.all([
    prisma.walletLedger.aggregate({ where: { ...where, type: "game_debit_mock" }, _sum: { amount: true } }),
    prisma.walletLedger.aggregate({ where: { ...where, type: "game_credit_mock" }, _sum: { amount: true } }),
    prisma.walletLedger.count({ where: { ...where, type: "game_debit_mock" } }),
    prisma.walletLedger.count({ where: { ...where, type: "game_credit_mock" } }),
  ]);
  // amounts: game_debit_mock is stored negative (credit removed), game_credit_mock
  // positive. Use absolute values for the totals.
  const into = toDecimal(intoAgg._sum.amount || "0.00").abs();
  const out = toDecimal(outAgg._sum.amount || "0.00").abs();
  const profit = into.minus(out); // house gross game profit (before provider share)
  return {
    totalIntoGame: into.toFixed(2),
    totalOutOfGame: out.toFixed(2),
    houseProfit: profit.toFixed(2),
    transfersIn: intoCount,
    transfersOut: outCount,
  };
}

// Breakdown of money-into-game by VENDOR, parsed from the ledger note
// "Transfer to OroPlay game <vendorCode>/<gameCode>". Gives a per-studio view of
// how much credit members pushed into each vendor (turnover proxy) over a period.
async function statsByVendor({ siteId, startDate, endDate, limit = 20 } = {}) {
  const where = { siteId, type: "game_debit_mock" };
  if (startDate || endDate) {
    where.createdAt = {};
    if (startDate) where.createdAt.gte = new Date(startDate);
    if (endDate) where.createdAt.lte = new Date(endDate);
  }
  const rows = await prisma.walletLedger.findMany({
    where,
    select: { amount: true, note: true },
    take: 5000,
    orderBy: { createdAt: "desc" },
  });
  const byVendor = {};
  for (const r of rows) {
    // note e.g. "Transfer to OroPlay game slot-pgsoft/cocktail-nite"
    const m = /game\s+([a-z0-9-]+)\//i.exec(String(r.note || ""));
    const vendor = m ? m[1] : "unknown";
    if (!byVendor[vendor]) byVendor[vendor] = { vendorCode: vendor, into: toDecimal("0.00"), count: 0 };
    byVendor[vendor].into = byVendor[vendor].into.plus(toDecimal(r.amount || "0.00").abs());
    byVendor[vendor].count += 1;
  }
  const list = Object.keys(byVendor)
    .map((k) => ({ vendorCode: k, into: byVendor[k].into.toFixed(2), count: byVendor[k].count }))
    .sort((a, b) => Number(b.into) - Number(a.into))
    .slice(0, Number(limit) || 20);
  return list;
}

// Per-day breakdown of house game profit for the last N days (for the report).
async function statsByDay({ siteId, days = 7 } = {}) {
  const n = Math.max(1, Math.min(Number(days) || 7, 90));
  const rows = [];
  const now = new Date();
  for (let i = n - 1; i >= 0; i -= 1) {
    const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i, 0, 0, 0);
    const dayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i, 23, 59, 59);
    // eslint-disable-next-line no-await-in-loop
    const s = await systemStats({ siteId, startDate: dayStart, endDate: dayEnd });
    rows.push({
      date: dayStart.toISOString().slice(0, 10),
      into: s.totalIntoGame,
      out: s.totalOutOfGame,
      profit: s.houseProfit,
    });
  }
  return rows;
}

// ---- Vendor on/off + badge settings (stored in SiteSetting.metadata.oroplay) ----
const VENDOR_BADGES = ["hit", "new", "event"]; // ฮิต / ใหม่ / กิจกรรม

function sanitizeVendorBadges(raw) {
  const out = {};
  if (raw && typeof raw === "object") {
    for (const k of Object.keys(raw)) {
      const v = String(raw[k] || "").toLowerCase();
      if (VENDOR_BADGES.indexOf(v) >= 0) out[String(k)] = v;
    }
  }
  return out;
}

// vendorCovers = { vendorCode: "/uploads/xxx.png" } cover image per provider.
// Accept only same-origin relative /uploads/ paths (uploaded via /admin/uploads/image)
// or https URLs; reject anything else (defense against javascript:/data: injection).
function sanitizeVendorCovers(raw) {
  const out = {};
  if (raw && typeof raw === "object") {
    for (const k of Object.keys(raw)) {
      const url = String(raw[k] || "").trim();
      if (!url) continue;
      // /member/vendor-logos/ = our own bundled static SVGs (safe, not user input).
      if (url.startsWith("/uploads/") || url.startsWith("/member/vendor-logos/") || url.startsWith("https://")) out[String(k)] = url.slice(0, 500);
    }
  }
  return out;
}

async function getVendorSettings(siteId) {
  const setting = await prisma.siteSetting.findFirst({ where: { siteId } });
  const meta = (setting && setting.metadata && typeof setting.metadata === "object") ? setting.metadata : {};
  const oro = (meta.oroplay && typeof meta.oroplay === "object") ? meta.oroplay : {};
  // disabledVendors = array of vendorCodes that are turned OFF.
  // vendorBadges = { vendorCode: "hit"|"new"|"event" } badge shown on member cards.
  // vendorCovers = { vendorCode: url } cover image per provider (game-art fallback).
  // vendorLogos = { vendorCode: url } provider logo shown on the lobby vendor rail.
  return {
    disabledVendors: Array.isArray(oro.disabledVendors) ? oro.disabledVendors : [],
    vendorBadges: sanitizeVendorBadges(oro.vendorBadges),
    vendorCovers: sanitizeVendorCovers(oro.vendorCovers),
    vendorLogos: sanitizeVendorCovers(oro.vendorLogos),
  };
}
async function setVendorSettings(siteId, disabledVendors, vendorBadges, vendorCovers, vendorLogos) {
  const setting = await prisma.siteSetting.findFirst({ where: { siteId } });
  const baseMeta = (setting && setting.metadata && typeof setting.metadata === "object") ? setting.metadata : {};
  const oro = (baseMeta.oroplay && typeof baseMeta.oroplay === "object") ? baseMeta.oroplay : {};
  const nextOro = { ...oro, disabledVendors: Array.isArray(disabledVendors) ? disabledVendors : [] };
  // Only overwrite badges/covers/logos when the caller provided them (back-compat).
  if (vendorBadges !== undefined) nextOro.vendorBadges = sanitizeVendorBadges(vendorBadges);
  if (vendorCovers !== undefined) nextOro.vendorCovers = sanitizeVendorCovers(vendorCovers);
  if (vendorLogos !== undefined) nextOro.vendorLogos = sanitizeVendorCovers(vendorLogos);
  const nextMeta = { ...baseMeta, oroplay: nextOro };
  if (setting) {
    await prisma.siteSetting.update({ where: { id: setting.id }, data: { metadata: nextMeta } });
  } else {
    await prisma.siteSetting.create({ data: { siteId, metadata: nextMeta } });
  }
  return { disabledVendors: nextOro.disabledVendors, vendorBadges: nextOro.vendorBadges || {}, vendorCovers: nextOro.vendorCovers || {}, vendorLogos: nextOro.vendorLogos || {} };
}

module.exports = {
  enabled,
  agentBalance,
  vendors,
  games,
  playerBalance,
  bettingHistory,
  systemStats,
  statsByDay,
  statsByVendor,
  agentConfig,
  getVendorSettings,
  setVendorSettings,
  VENDOR_BADGES,
};
