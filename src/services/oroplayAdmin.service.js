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

module.exports = {
  enabled,
  agentBalance,
  vendors,
  games,
  playerBalance,
  bettingHistory,
};
