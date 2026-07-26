"use strict";

const prisma = require("../config/prisma");
const { createWalletMovement } = require("./wallet.service");
const activityConfig = require("./activityConfig.service");

// One-time welcome bonus for the first LINE login ("แคมเปญ login ผ่าน LINE
// +เครดิต"). Amount + on/off are read from the admin-managed ActivityConfig
// ("line_login_bonus"). The grant is idempotent per member via the wallet
// ledger (referenceType "line_login_bonus"), so retries / repeated logins can
// never double-pay. The credit lands in the BONUS pocket (turnover-locked),
// which is the safe casino default for a promotional credit.
const CONFIG_KEY = "line_login_bonus";
const REFERENCE_TYPE = "line_login_bonus";
const FALLBACK_AMOUNT = 10; // THB

async function getConfig(siteId) {
  let enabled = true;
  let value = {};
  try {
    const cfg = await activityConfig.get(siteId, CONFIG_KEY);
    if (cfg) {
      if (cfg.enabled === false) enabled = false;
      value = (cfg.value && typeof cfg.value === "object") ? cfg.value : {};
    }
  } catch (_e) { /* fall through to defaults */ }
  if (value.enabled === false) enabled = false;
  const amt = Number(value.amount);
  const amount = Number.isFinite(amt) && amt > 0 ? amt : FALLBACK_AMOUNT;
  return { enabled, amount, name: value.name || "โบนัสล็อกอินผ่าน LINE (ครั้งแรก)" };
}

// Grant the one-time LINE login bonus if the campaign is enabled and this member
// has never received it. Never throws: a bonus failure must NOT block login.
// Returns { granted, amount?, walletBalance?, reason? }.
async function grantIfEligible(userId, siteId) {
  try {
    const cfg = await getConfig(siteId);
    if (!cfg.enabled || !(cfg.amount > 0)) return { granted: false, reason: "disabled" };

    return await prisma.$transaction(async (tx) => {
      const existing = await tx.walletLedger.findFirst({
        where: { userId, siteId, referenceType: REFERENCE_TYPE },
        select: { id: true },
      });
      if (existing) return { granted: false, reason: "already_granted" };

      const movement = await createWalletMovement({
        tx,
        userId,
        siteId,
        type: "bonus",
        amount: cfg.amount,
        walletKind: "bonus",
        referenceType: REFERENCE_TYPE,
        referenceId: `line_login_bonus_${userId}`,
        createdByType: "system",
        createdById: null,
        note: "โบนัสล็อกอินผ่าน LINE ครั้งแรก",
        transactionPrefix: "LINEB",
      });

      return { granted: true, amount: cfg.amount, walletBalance: movement.wallet.balance };
    });
  } catch (_e) {
    return { granted: false, reason: "error" };
  }
}

// Admin: read/update the LINE login bonus config.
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
  await activityConfig.set(siteId, CONFIG_KEY, payload);
  return getConfig(siteId);
}

module.exports = { getConfig, grantIfEligible, setConfig };
