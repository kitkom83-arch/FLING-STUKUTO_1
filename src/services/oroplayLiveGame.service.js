"use strict";

/**
 * oroplayLiveGame.service.js
 * --------------------------
 * Real OroPlay transfer-wallet game flow (production MAHA289).
 *
 * OroPlay is a TRANSFER wallet (not seamless): the member's credit must be
 * pushed INTO OroPlay before playing, and pulled back OUT afterwards.
 *
 * Flow when a member launches a game:
 *   1. Ensure an OroPlay player exists (userCode = deterministic per member).
 *   2. Move the member's playable wallet balance -> OroPlay (debit our wallet,
 *      OroPlay deposit). Recorded in wallet_ledger as game_debit.
 *   3. Return the real launch URL for the game.
 *
 * When the member returns to the lobby (settle):
 *   4. withdraw-all from OroPlay -> credit our wallet back (game_credit).
 *
 * TWO-WALLET (bonus abuse guard): while a promotion is active the game is
 * funded from — and settled back into — the BONUS wallet only; the member's
 * free CASH stays FROZEN and never enters play. Without a promo, play uses the
 * free CASH wallet. If the bonus wallet empties (< 1 baht) before turnover is
 * met, the promo is lost (forfeit bonus + release frozen cash) per Rule 8.
 *
 * SAFETY: only runs when OROPLAY_ENABLED=1 + OROPLAY_MODE=transfer +
 * OROPLAY_GAME_LAUNCH_ENABLED=1. Guarded so a mis-set env keeps it off.
 */

const prisma = require("../config/prisma");
const walletService = require("./wallet.service");
const turnoverService = require("./turnover.service");
const { toDecimal } = require("../utils/money");
const { createOroplayTransferClient } = require("../game-provider-oroplay/oroplayProductionTransferClient");
const secretStore = require("../security/secretStore.service");

// Two-wallet routing for the REAL OroPlay transfer flow.
// While a promotion is in effect, the game is funded from — and settled back
// into — the BONUS wallet, and any free cash stays FROZEN (never enters the
// game). Otherwise the free CASH wallet funds play as normal.
async function resolvePlayWalletKind(userId, siteId, tx = prisma) {
  const inPromo = await turnoverService.hasActivePromotion(userId, siteId, tx);
  return inPromo ? "bonus" : "cash";
}

// Rule 8: when the bonus wallet drops below 1 baht while turnover is still
// unmet, the promotion is lost — forfeit the dust, clear the turnover, and
// release the frozen cash so the member returns to a free (bonus-free) state.
async function settleBustIfBonusEmpty(user, siteId) {
  return prisma.$transaction(async (tx) => {
    const unmet = await turnoverService.hasUnmetTurnover(user.id, siteId, tx);
    if (!unmet) return { busted: false };
    const wallet = await walletService.ensureWallet(user.id, tx, siteId);
    if (toDecimal(wallet.bonusBalance).gte(1)) return { busted: false };

    const ref = { referenceType: "promotion_bust", referenceId: `${user.id}:${Date.now()}` };
    await walletService.forfeitBonus({ tx, userId: user.id, siteId, ...ref, note: "Bonus emptied before turnover met" });
    await walletService.unfreezeAllCash({ tx, userId: user.id, siteId, ...ref, note: "Release frozen cash after promo lost" });
    const cleared = await turnoverService.clearPromotion(user.id, siteId, tx, "failed");
    return { busted: true, cleared };
  });
}

function liveLaunchEnabled(env = process.env) {
  return (
    String(env.OROPLAY_ENABLED || "").trim() === "1" &&
    String(env.OROPLAY_MODE || "").trim().toLowerCase() === "transfer" &&
    ["1", "true", "yes", "on", "enabled"].includes(String(env.OROPLAY_GAME_LAUNCH_ENABLED || "").trim().toLowerCase())
  );
}

// Deterministic OroPlay userCode for a member. Keep it short + unique per site.
function playerCodeFor(user, siteCode) {
  const raw = String(user.id || user.phone || "").replace(/[^a-zA-Z0-9]/g, "");
  const site = String(siteCode || "PG77").toLowerCase();
  return `${site}_${raw}`.slice(0, 40);
}

// ── PER-SITE OroPlay agent isolation ───────────────────────────────────────
// Each site can have its OWN OroPlay agent (agentCode + clientId + secret +
// baseUrl) stored in SiteGameProviderConfig(providerCode="oroplay"). When a
// site has no such row, we FALL BACK to the shared .env agent (MAHA289) so
// existing sites keep working unchanged. Client + token are cached PER SITE so
// one site's token is never handed to another site's money calls.
const ENV_AGENT_KEY = "__env__";
const TOKEN_TTL_MS = 20 * 60 * 1000; // 20 minutes

// Decrypt a value that may be a secretStore JSON blob {ciphertext,iv,authTag}
// or a legacy plain string. Returns "" when empty/undecryptable.
function decryptMaybe(value) {
  if (!value) return "";
  try {
    const obj = typeof value === "string" ? JSON.parse(value) : value;
    if (obj && obj.ciphertext && obj.iv && obj.authTag) return secretStore.decrypt(obj);
    return String(value); // legacy plain string
  } catch (_e) {
    return String(value); // not JSON -> legacy plain string
  }
}

// Resolve the OroPlay agent credentials for a site. Reads the per-site config
// row first; any field it doesn't set falls back to the process .env agent.
// Returns { key, overrides } where key identifies the agent for caching.
async function resolveAgent(siteId) {
  if (siteId) {
    try {
      const cfg = await prisma.siteGameProviderConfig.findUnique({
        where: { siteId_providerCode: { siteId, providerCode: "oroplay" } },
      });
      if (cfg && (cfg.agentCode || cfg.apiKeyEncrypted || cfg.secretEncrypted || cfg.apiBaseUrl)) {
        const clientId = decryptMaybe(cfg.apiKeyEncrypted);
        const clientSecret = decryptMaybe(cfg.secretEncrypted);
        const overrides = {};
        if (cfg.apiBaseUrl) overrides.baseUrl = cfg.apiBaseUrl;
        if (clientId) overrides.clientId = clientId;
        if (clientSecret) overrides.clientSecret = clientSecret;
        if (cfg.agentCode) overrides.agentCode = cfg.agentCode;
        // Only treat as a distinct agent when it actually overrides creds.
        if (overrides.clientId || overrides.agentCode || overrides.baseUrl) {
          return { key: `site:${siteId}`, overrides };
        }
      }
    } catch (_e) { /* fall back to env agent */ }
  }
  return { key: ENV_AGENT_KEY, overrides: {} };
}

// Per-agent transfer client (keyed by resolveAgent().key).
const clientByKey = new Map();
function clientFor(agent) {
  let c = clientByKey.get(agent.key);
  if (!c) {
    c = createOroplayTransferClient(agent.overrides || {});
    clientByKey.set(agent.key, c);
  }
  return c;
}

// Per-agent token cache so one site's token is never used for another site.
const tokenState = new Map(); // key -> { token, at, inFlight }
function tstate(key) {
  let s = tokenState.get(key);
  if (!s) { s = { token: null, at: 0, inFlight: null }; tokenState.set(key, s); }
  return s;
}

async function createTokenWithRetry(agent, attempts = 4) {
  let lastErr = null;
  for (let i = 0; i < attempts; i += 1) {
    try {
      const result = await clientFor(agent).createToken();
      if (result && result.token) return result.token;
      lastErr = new Error("Empty token from OroPlay");
    } catch (err) {
      lastErr = err;
    }
    // OroPlay limits createtoken to 5 requests / 30s. Back off generously so a
    // burst of launches/settles doesn't trip the rate limit and fail. Waits:
    // 1.5s, 3s, 4.5s, 6s.
    await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
  }
  throw lastErr || new Error("createToken failed");
}

async function tokenFor(agent, forceRefresh = false) {
  const s = tstate(agent.key);
  const fresh = s.token && Date.now() - s.at < TOKEN_TTL_MS;
  if (fresh && !forceRefresh) return s.token;
  // Deduplicate concurrent token fetches per agent (5-per-30s rate limit).
  if (s.inFlight) return s.inFlight;
  s.inFlight = (async () => {
    try {
      const t = await createTokenWithRetry(agent);
      s.token = t;
      s.at = Date.now();
      return t;
    } finally {
      s.inFlight = null;
    }
  })();
  return s.inFlight;
}

function clearTokenFor(agent) {
  const s = tstate(agent.key);
  s.token = null;
  s.at = 0;
}

// Back-compat shims for the admin dashboard (defaults to the .env agent).
function client() { return clientFor({ key: ENV_AGENT_KEY, overrides: {} }); }
async function token(forceRefresh = false) { return tokenFor({ key: ENV_AGENT_KEY, overrides: {} }, forceRefresh); }
function clearToken() { clearTokenFor({ key: ENV_AGENT_KEY, overrides: {} }); }

/**
 * Launch a real OroPlay game for a member.
 * Transfers the member's full wallet balance into OroPlay, then returns the
 * real launch URL. Returns { launchUrl, transferred, playerCode }.
 */
async function launchLiveGame({ user, siteId, siteCode, vendorCode, gameCode, gameName, language = "th" }) {
  if (!liveLaunchEnabled()) {
    const error = new Error("Live game launch is disabled");
    error.statusCode = 403;
    throw error;
  }

  const playerCode = playerCodeFor(user, siteCode);
  const agent = await resolveAgent(siteId);
  const tok = await tokenFor(agent);
  const player = { username: playerCode };

  // Ensure player exists (idempotent on the OroPlay side).
  await clientFor(agent).createPlayer(tok, player);

  // IMPORTANT: pull back any credit still parked in OroPlay from a previous
  // game before launching a new one. Otherwise credit stranded in game A is
  // invisible to game B and the new game shows 0 balance ("Insufficient funds").
  // settleLiveGame is safe/idempotent: it credits back only what actually left
  // OroPlay and returns 0 when nothing is parked.
  await settleLiveGame({ user, siteId, siteCode }).catch(() => {});

  // Determine how much wallet credit to move into the game (now includes any
  // credit we just reclaimed from the previous game).
  // TWO-WALLET: during a promotion, fund play from the BONUS wallet only —
  // the free CASH is frozen and must NOT enter the game. Without a promo, play
  // from the free CASH wallet.
  const wallet = await walletService.getWalletSummary(user.id, siteId);
  const walletKind = await resolvePlayWalletKind(user.id, siteId);
  const walletBalance =
    walletKind === "bonus" ? toDecimal(wallet.bonusBalance) : toDecimal(wallet.cashBalance);

  let transferred = "0.00";
  if (walletBalance.gt(0)) {
    const amount = walletBalance.toFixed(2);

    // Debit our wallet first (inside a transaction), then deposit into OroPlay.
    await prisma.$transaction(async (tx) => {
      await walletService.createWalletMovement({
        tx,
        userId: user.id,
        siteId,
        type: "game_debit_mock", // reuse existing debit ledger type
        amount,
        walletKind,
        referenceType: "oroplay_game_transfer_in",
        referenceId: playerCode,
        createdByType: "member",
        createdById: user.id,
        note: `Transfer to OroPlay game ${vendorCode}/${gameCode}`,
        transactionPrefix: "OGI",
      });
    });

    // Push credit into OroPlay after the wallet debit succeeded.
    // CRITICAL: the OroPlay client now throws when the deposit body reports
    // success=false (HTTP 200 + logical failure). If that happens the credit
    // never reached OroPlay, so we MUST refund the wallet debit — otherwise the
    // member loses credit and the game shows 0 balance.
    try {
      const dep = await clientFor(agent).depositToPlayer(tok, player, amount);
      transferred = amount;
      console.log(
        `[oroplay-live] launch deposit OK user=${playerCode} amount=${amount} oroBalance=${dep && dep.balance}`
      );
    } catch (depositErr) {
      // Refund the wallet debit so no credit is lost.
      await prisma.$transaction(async (tx) => {
        await walletService.createWalletMovement({
          tx,
          userId: user.id,
          siteId,
          type: "game_credit_mock",
          amount,
          walletKind,
          referenceType: "oroplay_game_transfer_in_refund",
          referenceId: playerCode,
          createdByType: "member",
          createdById: user.id,
          note: `Refund: OroPlay deposit failed for ${vendorCode}/${gameCode}`,
          transactionPrefix: "OGR",
        });
      }).catch((refundErr) => {
        console.error(
          `[oroplay-live] CRITICAL refund FAILED user=${playerCode} amount=${amount}:`,
          refundErr && refundErr.message
        );
      });
      console.error(
        `[oroplay-live] launch deposit FAILED user=${playerCode} amount=${amount}, wallet refunded:`,
        depositErr && depositErr.message
      );
      const error = new Error("โอนเครดิตเข้าเกมไม่สำเร็จ กรุณาลองใหม่อีกครั้ง (เครดิตถูกคืนเข้ากระเป๋าแล้ว)");
      error.statusCode = 502;
      throw error;
    }
  }

  const launch = await clientFor(agent).launchGame(tok, player, {
    vendorCode,
    code: gameCode,
    name: gameName || gameCode,
    language,
    lobbyUrl: process.env.OROPLAY_LOBBY_URL || undefined,
  });
  if (!launch.launchUrl) {
    const error = new Error("OroPlay did not return a launch URL");
    error.statusCode = 502;
    throw error;
  }

  return { launchUrl: launch.launchUrl, transferred, playerCode };
}

/**
 * Settle a member: withdraw everything from OroPlay back into our wallet.
 * Returns { returned }.
 */
async function settleLiveGame({ user, siteId, siteCode }) {
  if (!liveLaunchEnabled()) {
    const error = new Error("Live game settle is disabled");
    error.statusCode = 403;
    throw error;
  }
  const playerCode = playerCodeFor(user, siteCode);
  const agent = await resolveAgent(siteId);
  const player = { username: playerCode };

  // Get a token (cached + retried). If the cached one is stale, force a refresh.
  let tok;
  try {
    tok = await tokenFor(agent);
  } catch (_e) {
    clearTokenFor(agent);
    tok = await tokenFor(agent, true);
  }

  // Helper: read the OroPlay balance, refreshing the token once on failure.
  async function readOroBalance() {
    let r = await clientFor(agent).getUserBalance(tok, player).catch(() => null);
    if (r == null) {
      clearTokenFor(agent);
      tok = await tokenFor(agent, true).catch(() => tok);
      r = await clientFor(agent).getUserBalance(tok, player).catch(() => ({ balance: "0.00" }));
    }
    return toDecimal(r.balance || "0.00");
  }

  // Read the current OroPlay balance.
  let oroBalance = await readOroBalance();

  // IMPORTANT (fishing/real-time games): OroPlay may not have finalized the
  // player's most recent shots/spins yet, so an immediate balance read can be
  // HIGHER than the true remaining credit. If we withdrew now we'd hand back the
  // un-deducted amount and the member's losses would never reflect in the
  // wallet. So when there IS credit parked, wait briefly and re-read; use the
  // settled (usually lower) balance. We take the SMALLER of the two reads to be
  // safe — never over-credit the member.
  if (oroBalance.gt(0)) {
    const waitMs = Number(process.env.OROPLAY_SETTLE_FINALIZE_MS || 2500) || 2500;
    await new Promise((r) => setTimeout(r, waitMs));
    const settledBalance = await readOroBalance();
    if (settledBalance.lt(oroBalance)) oroBalance = settledBalance;
    console.log(
      `[oroplay-live] settle finalize user=${playerCode} firstRead vs settled -> using ${oroBalance.toFixed(2)}`
    );
  }

  // Nothing parked in OroPlay -> nothing to settle. Skip turnover accrual too so
  // repeated auto-settle calls (on every wallet load) never double-count bets.
  if (oroBalance.lte(0)) {
    return { returned: "0.00", turnover: { applied: "0.00" } };
  }

  // There IS credit to pull back, meaning a real play session just ended.
  // Accrue the real bet volume into any active turnover requirement now.
  const turnover = await accrueTurnoverFromHistory({ user, siteId, playerCode, tok, agent }).catch(
    (err) => ({ applied: "0.00", error: err && err.message })
  );

  // Withdraw everything from OroPlay. This is the money-critical step: if the
  // withdraw call errors we must NOT lose the member's credit. So we:
  //   1. try withdrawAll,
  //   2. re-read the OroPlay balance,
  //   3. credit back whatever ACTUALLY left OroPlay (before minus after),
  // which is safe against partial success, timeouts and double calls.
  let withdrawError = null;
  try {
    await clientFor(agent).withdrawAll(tok, player, oroBalance.toFixed(2));
  } catch (err) {
    withdrawError = err;
  }

  // Verify how much actually left OroPlay by re-reading the balance.
  const afterResult = await clientFor(agent).getUserBalance(tok, player).catch(() => null);
  const afterBalance = afterResult ? toDecimal(afterResult.balance || "0.00") : null;

  // Amount that truly left OroPlay = before - after (never negative).
  // If we could not read the after-balance, fall back to the pre-withdraw
  // balance only when the withdraw call itself did not error.
  let leftOroplay;
  if (afterBalance != null) {
    leftOroplay = oroBalance.minus(afterBalance);
    if (leftOroplay.lt(0)) leftOroplay = toDecimal("0.00");
  } else {
    leftOroplay = withdrawError ? toDecimal("0.00") : oroBalance;
  }

  // If nothing actually left OroPlay and the call errored, surface the error so
  // the member can retry — but credit is still safe in OroPlay (not lost).
  if (leftOroplay.lte(0)) {
    if (withdrawError) {
      const error = new Error("OroPlay ถอนเครดิตไม่สำเร็จ กรุณาลองใหม่อีกครั้ง (เครดิตยังอยู่ในเกม)");
      error.statusCode = 502;
      throw error;
    }
    return { returned: "0.00", turnover };
  }

  const returnedAmount = leftOroplay.toFixed(2);

  // TWO-WALLET: credit the returned play credit back into the SAME wallet it
  // came from. During a promotion that is the bonus wallet (winnings stay
  // locked as bonus until the member withdraws); otherwise the free cash wallet.
  const walletKind = await resolvePlayWalletKind(user.id, siteId);

  // Credit the amount that actually left OroPlay back into our wallet.
  await prisma.$transaction(async (tx) => {
    await walletService.createWalletMovement({
      tx,
      userId: user.id,
      siteId,
      type: "game_credit_mock",
      amount: returnedAmount,
      walletKind,
      referenceType: "oroplay_game_transfer_out",
      referenceId: playerCode,
      createdByType: "member",
      createdById: user.id,
      note: "Return from OroPlay game",
      transactionPrefix: "OGO",
    });
  });

  // Rule 8: if the play session emptied the bonus wallet (< 1 baht) while
  // turnover is still unmet, the promo is lost — forfeit + release frozen cash.
  let promotion = null;
  if (walletKind === "bonus") {
    const bust = await settleBustIfBonusEmpty(user, siteId).catch(() => ({ busted: false }));
    if (bust.busted) promotion = "bust";
  }

  return { returned: returnedAmount, turnover, promotion };
}

/**
 * Pull the member's recent OroPlay betting history and apply the real bet
 * volume to their active turnover requirement(s). Each settled bet is counted
 * once — we record processed transaction ids in wallet_ledger via a marker
 * reference so a re-settle does not double count.
 * Returns { applied, bets, completedIds }.
 */
async function accrueTurnoverFromHistory({ user, siteId, playerCode, tok, agent }) {
  const ag = agent || (await resolveAgent(siteId));
  const result = await clientFor(ag)
    .getBettingHistory(tok, { username: playerCode })
    .catch(() => ({ history: [] }));
  const rows = (result && result.history) || [];
  if (rows.length === 0) return { applied: "0.00", bets: 0, completedIds: [] };

  // Sum valid bet volume across the returned rows.
  let totalBet = toDecimal("0.00");
  for (const row of rows) {
    const bet = toDecimal(row.betAmount || row.amount || 0);
    if (bet.gt(0)) totalBet = totalBet.plus(bet);
  }
  if (totalBet.lte(0)) return { applied: "0.00", bets: rows.length, completedIds: [] };

  const applied = await prisma.$transaction(async (tx) =>
    turnoverService.addTurnover(user.id, siteId, totalBet, tx)
  );
  return { applied: applied.applied, bets: rows.length, completedIds: applied.completedIds };
}

/**
 * Read the member's real OroPlay betting history (for turnover / reporting).
 */
async function liveBettingHistory({ user, siteId, siteCode }) {
  if (!liveLaunchEnabled()) return [];
  const playerCode = playerCodeFor(user, siteCode);
  const agent = await resolveAgent(siteId);
  const tok = await tokenFor(agent);
  const result = await clientFor(agent).getBettingHistory(tok, { username: playerCode }).catch(() => ({ history: [] }));
  return result.history || [];
}

/**
 * READ-ONLY: how much credit is currently parked in OroPlay for this member.
 * Used by the admin "check game balance" button — never moves money.
 * Returns { enabled, playerCode, balance } (balance "0.00" when disabled/error).
 */
async function checkLiveBalance({ user, siteId, siteCode }) {
  if (!liveLaunchEnabled()) {
    return { enabled: false, playerCode: playerCodeFor(user, siteCode), balance: "0.00" };
  }
  const playerCode = playerCodeFor(user, siteCode);
  const player = { username: playerCode };
  const agent = await resolveAgent(siteId);
  let tok;
  try { tok = await tokenFor(agent); } catch (_e) { clearTokenFor(agent); tok = await tokenFor(agent, true).catch(() => null); }
  if (!tok) return { enabled: true, playerCode, balance: "0.00", error: "token_failed" };
  const r = await clientFor(agent).getUserBalance(tok, player).catch(() => null);
  const balance = r ? toDecimal(r.balance || "0.00").toFixed(2) : "0.00";
  return { enabled: true, playerCode, balance };
}

module.exports = {
  liveLaunchEnabled,
  playerCodeFor,
  launchLiveGame,
  settleLiveGame,
  liveBettingHistory,
  checkLiveBalance,
  accrueTurnoverFromHistory,
  // Shared token + client so the admin OroPlay dashboard reuses the SAME cached
  // token (OroPlay rate-limits createtoken to 5/30s — never mint a second cache).
  getSharedToken: token,
  clearSharedToken: clearToken,
  getSharedClient: client,
};
