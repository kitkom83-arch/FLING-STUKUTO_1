const { Prisma } = require("@prisma/client");
const prisma = require("../config/prisma");
const { assertPositiveAmount, toDecimal } = require("../utils/money");
const { transactionId } = require("../utils/ids");

const CREDIT_TYPES = new Set([
  "deposit",
  "bonus",
  "admin_add_credit",
  "promotion_bonus",
  "cashback",
  "commission",
  "point_exchange",
  "game_credit_mock",
  "wallet_transfer_in",
]);

const DEBIT_TYPES = new Set([
  "withdraw",
  "admin_remove_credit",
  "game_debit_mock",
  "wallet_transfer_out",
  "bonus_forfeit",
]);

// Two-wallet model: total `balance` is always the sum of the three sub-balances.
// cash   = เงินฝากเพียวๆ เล่น/ถอนได้อิสระเมื่อไม่ติดโปร
// bonus  = เงินติดโปร (ล็อกเทิร์น) เล่นได้เฉพาะระหว่างติดโปร
// frozen = เงินสดที่ถูก freeze ชั่วคราวระหว่างติดโปร (โชว์ให้เห็นแต่ใช้ไม่ได้)
// referral = กระเป๋าแนะนำเพื่อน (คอมมิชชั่น) มีเงื่อนไขการถอนแยกจากกระเป๋าหลัก
const WALLET_KINDS = new Set(["cash", "bonus", "frozen", "referral"]);
const WALLET_KIND_FIELDS = {
  cash: "cashBalance",
  bonus: "bonusBalance",
  frozen: "frozenCashBalance",
  referral: "referralBalance",
};

function walletKindField(walletKind) {
  const field = WALLET_KIND_FIELDS[walletKind];
  if (!field) {
    const error = new Error(`Unsupported wallet kind: ${walletKind}`);
    error.statusCode = 400;
    throw error;
  }
  return field;
}

async function ensureWallet(userId, tx = prisma, siteId = null) {
  const wallet = await tx.walletAccount.findUnique({ where: { userId } });
  if (wallet) return wallet;
  let resolvedSiteId = siteId;
  if (!resolvedSiteId) {
    const user = await tx.user.findUnique({ where: { id: userId }, select: { siteId: true } });
    resolvedSiteId = user && user.siteId;
  }
  return tx.walletAccount.create({
    data: {
      siteId: resolvedSiteId,
      userId,
      balance: new Prisma.Decimal("0.00"),
      cashBalance: new Prisma.Decimal("0.00"),
      bonusBalance: new Prisma.Decimal("0.00"),
      frozenCashBalance: new Prisma.Decimal("0.00"),
      referralBalance: new Prisma.Decimal("0.00"),
      currency: "THB",
    },
  });
}

async function getWalletSummary(userId, siteId = null) {
  const wallet = await ensureWallet(userId, prisma, siteId);
  return {
    balance: wallet.balance,
    cashBalance: wallet.cashBalance,
    bonusBalance: wallet.bonusBalance,
    frozenCashBalance: wallet.frozenCashBalance,
    referralBalance: wallet.referralBalance,
    currency: wallet.currency,
  };
}

async function listLedger(userId, query = {}, siteId = null) {
  const take = Math.min(Number(query.limit || 50), 100);
  return prisma.walletLedger.findMany({
    where: { userId, ...(siteId ? { siteId } : {}) },
    orderBy: { createdAt: "desc" },
    take,
  });
}

function ledgerDirection(type) {
  if (CREDIT_TYPES.has(type)) return "credit";
  if (DEBIT_TYPES.has(type)) return "debit";
  const error = new Error(`Unsupported ledger type: ${type}`);
  error.statusCode = 400;
  throw error;
}

async function createWalletMovement({
  tx = prisma,
  userId,
  siteId = null,
  type,
  amount,
  walletKind = "cash",
  referenceType = null,
  referenceId = null,
  createdByType,
  createdById = null,
  note = null,
  transactionPrefix = "WLG",
}) {
  if (tx === prisma) {
    const error = new Error("Wallet movement must run inside prisma.$transaction()");
    error.statusCode = 500;
    throw error;
  }

  if (!referenceType || !referenceId) {
    const error = new Error("Wallet ledger reference_type and reference_id are required");
    error.statusCode = 400;
    throw error;
  }

  const positiveAmount = assertPositiveAmount(amount);
  const direction = ledgerDirection(type);
  const subField = walletKindField(walletKind);

  let resolvedSiteId = siteId;
  if (!resolvedSiteId) {
    const user = await tx.user.findUnique({ where: { id: userId }, select: { siteId: true } });
    resolvedSiteId = user && user.siteId;
  }

  const wallet = await ensureWallet(userId, tx, resolvedSiteId);
  const balanceBefore = toDecimal(wallet.balance);
  const subBefore = toDecimal(wallet[subField]);
  const balanceAfter =
    direction === "credit"
      ? balanceBefore.plus(positiveAmount)
      : balanceBefore.minus(positiveAmount);
  const subAfter =
    direction === "credit"
      ? subBefore.plus(positiveAmount)
      : subBefore.minus(positiveAmount);

  // Guard on the sub-balance being moved: a bonus/frozen debit must never
  // dip into cash, and vice-versa. Keeping each pocket non-negative also
  // guarantees the grand total stays non-negative.
  if (subAfter.lt(0)) {
    const error = new Error(`Insufficient ${walletKind} wallet balance`);
    error.statusCode = 400;
    throw error;
  }

  const ledgerAmount = direction === "credit" ? positiveAmount : positiveAmount.negated();

  const updatedWallet = await tx.walletAccount.update({
    where: { userId },
    data: { balance: balanceAfter, [subField]: subAfter },
  });

  const ledger = await tx.walletLedger.create({
    data: {
      transactionId: transactionId(transactionPrefix),
      siteId: resolvedSiteId,
      userId,
      type,
      amount: ledgerAmount,
      walletKind,
      balanceBefore,
      balanceAfter,
      referenceType,
      referenceId,
      createdByType,
      createdById,
      note,
    },
  });

  return {
    wallet: updatedWallet,
    ledger,
  };
}

// Net-zero transfer between two pockets of the same wallet (total unchanged).
// Implemented as a debit from `from` + credit to `to` so the ledger stays a
// faithful double-entry audit trail.
async function moveBetweenWallets({
  tx = prisma,
  userId,
  siteId = null,
  from,
  to,
  amount,
  referenceType,
  referenceId,
  createdByType = "system",
  createdById = null,
  note = null,
}) {
  const out = await createWalletMovement({
    tx,
    userId,
    siteId,
    type: "wallet_transfer_out",
    walletKind: from,
    amount,
    referenceType,
    referenceId,
    createdByType,
    createdById,
    note,
  });
  const into = await createWalletMovement({
    tx,
    userId,
    siteId: siteId || out.wallet.siteId,
    type: "wallet_transfer_in",
    walletKind: to,
    amount,
    referenceType,
    referenceId,
    createdByType,
    createdById,
    note,
  });
  return { wallet: into.wallet, outLedger: out.ledger, inLedger: into.ledger };
}

async function freezeCash({ tx, userId, siteId = null, amount, referenceType, referenceId, note = null }) {
  return moveBetweenWallets({
    tx,
    userId,
    siteId,
    from: "cash",
    to: "frozen",
    amount,
    referenceType,
    referenceId,
    note: note || "Freeze cash during active promotion",
  });
}

async function unfreezeCash({ tx, userId, siteId = null, amount, referenceType, referenceId, note = null }) {
  return moveBetweenWallets({
    tx,
    userId,
    siteId,
    from: "frozen",
    to: "cash",
    amount,
    referenceType,
    referenceId,
    note: note || "Unfreeze cash after promotion ended",
  });
}

async function moveCashToBonus({ tx, userId, siteId = null, amount, referenceType, referenceId, note = null }) {
  return moveBetweenWallets({
    tx,
    userId,
    siteId,
    from: "cash",
    to: "bonus",
    amount,
    referenceType,
    referenceId,
    note: note || "Move deposit portion into bonus wallet",
  });
}

// Forfeit whatever is left in the bonus pocket (bust or capped excess).
// Genuinely removes money from the player, so it is a real debit.
async function forfeitBonus({ tx, userId, siteId = null, referenceType, referenceId, note = null }) {
  const wallet = await ensureWallet(userId, tx, siteId);
  const bonus = toDecimal(wallet.bonusBalance);
  if (bonus.lte(0)) {
    return { wallet, forfeited: toDecimal("0.00"), ledger: null };
  }
  const movement = await createWalletMovement({
    tx,
    userId,
    siteId,
    type: "bonus_forfeit",
    walletKind: "bonus",
    amount: bonus,
    referenceType,
    referenceId,
    createdByType: "system",
    note: note || "Forfeit remaining bonus wallet",
  });
  return { wallet: movement.wallet, forfeited: bonus, ledger: movement.ledger };
}

// Activate a promotion on the wallet: move the deposit portion that enters the
// promo into the bonus pocket, then freeze every remaining baht of cash so the
// player can only wager from the bonus wallet until the promo resolves.
// The granted bonus itself is credited separately by the caller (walletKind:"bonus").
async function activatePromotionWallet({
  tx,
  userId,
  siteId = null,
  depositPortion,
  referenceType,
  referenceId,
  note = null,
}) {
  const wallet = await ensureWallet(userId, tx, siteId);
  const cash = toDecimal(wallet.cashBalance);
  const requested = toDecimal(depositPortion || "0.00");
  // Strict: a deposit-promo requires the full deposit portion to exist in cash.
  // If the caller asked to move more cash than the player holds, fail closed
  // (the claim guard should have caught it — this is the last-line safety).
  if (requested.gt(cash)) {
    const error = new Error(
      `เงินสดในกระเป๋าไม่พอสำหรับโปรโมชั่นนี้ (ต้องมี ${requested.toFixed(2)} บาท มี ${cash.toFixed(2)} บาท)`
    );
    error.statusCode = 400;
    error.code = "insufficient_cash_for_promotion";
    throw error;
  }
  const moveAmount = requested;

  let moved = toDecimal("0.00");
  if (moveAmount.gt(0)) {
    await moveCashToBonus({ tx, userId, siteId, amount: moveAmount, referenceType, referenceId, note });
    moved = moveAmount;
  }

  const afterMove = await ensureWallet(userId, tx, siteId);
  const remainingCash = toDecimal(afterMove.cashBalance);
  let frozen = toDecimal("0.00");
  if (remainingCash.gt(0)) {
    const result = await freezeCash({
      tx,
      userId,
      siteId,
      amount: remainingCash,
      referenceType,
      referenceId,
      note,
    });
    frozen = remainingCash;
    return { wallet: result.wallet, moved, frozen };
  }

  return { wallet: afterMove, moved, frozen };
}

// Release all frozen cash back to the cash pocket (promo ended).
async function unfreezeAllCash({ tx, userId, siteId = null, referenceType, referenceId, note = null }) {
  const wallet = await ensureWallet(userId, tx, siteId);
  const frozen = toDecimal(wallet.frozenCashBalance);
  if (frozen.lte(0)) {
    return { wallet, released: toDecimal("0.00") };
  }
  const result = await unfreezeCash({ tx, userId, siteId, amount: frozen, referenceType, referenceId, note });
  return { wallet: result.wallet, released: frozen };
}

module.exports = {
  CREDIT_TYPES,
  DEBIT_TYPES,
  WALLET_KINDS,
  WALLET_KIND_FIELDS,
  ensureWallet,
  getWalletSummary,
  listLedger,
  createWalletMovement,
  moveBetweenWallets,
  freezeCash,
  unfreezeCash,
  unfreezeAllCash,
  moveCashToBonus,
  forfeitBonus,
  activatePromotionWallet,
};
