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
 *   2. Move the member's whole wallet balance -> OroPlay (debit our wallet,
 *      OroPlay deposit). Recorded in wallet_ledger as game_debit.
 *   3. Return the real launch URL for the game.
 *
 * When the member returns to the lobby (settle):
 *   4. withdraw-all from OroPlay -> credit our wallet back (game_credit).
 *
 * SAFETY: only runs when OROPLAY_ENABLED=1 + OROPLAY_MODE=transfer +
 * OROPLAY_GAME_LAUNCH_ENABLED=1. Guarded so a mis-set env keeps it off.
 */

const prisma = require("../config/prisma");
const walletService = require("./wallet.service");
const { toDecimal } = require("../utils/money");
const { createOroplayTransferClient } = require("../game-provider-oroplay/oroplayProductionTransferClient");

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

let sharedClient = null;
function client() {
  if (!sharedClient) sharedClient = createOroplayTransferClient();
  return sharedClient;
}

async function token() {
  const result = await client().createToken();
  return result.token;
}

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
  const tok = await token();
  const player = { username: playerCode };

  // Ensure player exists (idempotent on the OroPlay side).
  await client().createPlayer(tok, player);

  // Determine how much wallet credit to move into the game.
  const wallet = await walletService.getWalletSummary(user.id, siteId);
  const walletBalance = toDecimal(wallet.balance);

  let transferred = "0.00";
  if (walletBalance.gt(0)) {
    // Debit our wallet first (inside a transaction), then deposit into OroPlay.
    await prisma.$transaction(async (tx) => {
      await walletService.createWalletMovement({
        tx,
        userId: user.id,
        siteId,
        type: "game_debit_mock", // reuse existing debit ledger type
        amount: walletBalance.toFixed(2),
        referenceType: "oroplay_game_transfer_in",
        referenceId: playerCode,
        createdByType: "member",
        createdById: user.id,
        note: `Transfer to OroPlay game ${vendorCode}/${gameCode}`,
        transactionPrefix: "OGI",
      });
    });
    // Push credit into OroPlay after the wallet debit succeeded.
    await client().depositToPlayer(tok, player, walletBalance.toFixed(2));
    transferred = walletBalance.toFixed(2);
  }

  const launch = await client().launchGame(tok, player, {
    vendorCode,
    code: gameCode,
    name: gameName || gameCode,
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
  const tok = await token();
  const player = { username: playerCode };

  // Read the current OroPlay balance, then withdraw all of it.
  const balanceResult = await client().getUserBalance(tok, player).catch(() => ({ balance: "0.00" }));
  const oroBalance = toDecimal(balanceResult.balance || "0.00");

  if (oroBalance.lte(0)) {
    return { returned: "0.00" };
  }

  const withdrawResult = await client().withdrawAll(tok, player, oroBalance.toFixed(2));
  const returnedAmount = toDecimal(
    withdrawResult && withdrawResult.balance != null ? oroBalance : oroBalance
  ).toFixed(2);

  // Credit the withdrawn amount back into our wallet.
  await prisma.$transaction(async (tx) => {
    await walletService.createWalletMovement({
      tx,
      userId: user.id,
      siteId,
      type: "game_credit_mock",
      amount: returnedAmount,
      referenceType: "oroplay_game_transfer_out",
      referenceId: playerCode,
      createdByType: "member",
      createdById: user.id,
      note: "Return from OroPlay game",
      transactionPrefix: "OGO",
    });
  });

  return { returned: returnedAmount };
}

/**
 * Read the member's real OroPlay betting history (for turnover / reporting).
 */
async function liveBettingHistory({ user, siteCode }) {
  if (!liveLaunchEnabled()) return [];
  const playerCode = playerCodeFor(user, siteCode);
  const tok = await token();
  const result = await client().getBettingHistory(tok, { username: playerCode }).catch(() => ({ history: [] }));
  return result.history || [];
}

module.exports = {
  liveLaunchEnabled,
  playerCodeFor,
  launchLiveGame,
  settleLiveGame,
  liveBettingHistory,
};
