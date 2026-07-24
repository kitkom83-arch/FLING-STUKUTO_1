"use strict";

const prisma = require("../config/prisma");
const { assertPositiveAmount } = require("../utils/money");
const { transactionId } = require("../utils/ids");
const { createWalletMovement } = require("./wallet.service");
const authProviderService = require("./authProvider.service");
const { createTrueMoneyAdapter } = require("../adapters/truemoney");
const env = require("../config/env");

/**
 * TrueMoney Wallet (TMNOne) auto-deposit via reconciliation.
 *
 * Flow (Bank-Feed style): the member declares they transferred `amount` to our
 * TrueMoney wallet -> we create a pending deposit -> we poll the wallet's
 * incoming transfers and MATCH one to the pending deposit (by amount + a time
 * window) -> auto-credit atomically.
 *
 * Rules (per the deposit brief): the provider only supplies DATA; our guards
 * decide. FAIL-CLOSED: if no confident match, DO NOT credit (deposit stays
 * pending/checking for manual review). Idempotency: each TMNOne transfer
 * reference credits at most one deposit (stored in note "tmnRef:<ref>"), and
 * the wallet ledger row has a unique transactionId.
 */

const PROVIDER = "truemoney";
const DEFAULT_MATCH_WINDOW_MIN = 120; // match transfers within +/- this window

async function resolveConfig(siteId) {
  const active = await authProviderService.isActive(siteId, PROVIDER);
  if (!active) return null;
  const cfg = await authProviderService.getConfig(siteId, PROVIDER);
  return cfg.publicConfig || {};
}

// Build the adapter (live only when SLIP_OCR-like runtime + pin present).
async function buildAdapter(siteId, config) {
  const runtimeMode = String(env.truemoney && env.truemoney.mode ? env.truemoney.mode : (process.env.TRUEMONEY_MODE || "mock")).toLowerCase();
  if (config && runtimeMode === "live") {
    const pin = await authProviderService.getSecret(siteId, PROVIDER);
    if (pin) return createTrueMoneyAdapter({ mode: "live", config, pin });
  }
  return createTrueMoneyAdapter({ mode: "mock", config: config || {} });
}

// Has this TMNOne transfer reference already credited a deposit? (idempotent)
async function refAlreadyUsed(siteId, ref, excludeId) {
  if (!ref) return false;
  const existing = await prisma.depositTransaction.findFirst({
    where: {
      siteId,
      id: excludeId ? { not: excludeId } : undefined,
      status: { in: ["approved", "auto_approved"] },
      note: { contains: `tmnRef:${ref}` },
    },
    select: { id: true },
  });
  return Boolean(existing);
}

// Credit a matched deposit atomically. Re-checks state to avoid double credit.
async function creditMatched(deposit, transfer) {
  return prisma.$transaction(async (tx) => {
    const fresh = await tx.depositTransaction.findUnique({ where: { id: deposit.id } });
    if (!fresh || !["pending", "checking"].includes(fresh.status)) {
      const e = new Error("Deposit already processed");
      e.statusCode = 409;
      throw e;
    }
    const movement = await createWalletMovement({
      tx,
      userId: fresh.userId,
      siteId: fresh.siteId,
      type: "deposit",
      amount: fresh.amount,
      referenceType: "deposit",
      referenceId: fresh.id,
      createdByType: "system",
      createdById: null,
      note: `TrueMoney auto-approved ${fresh.transactionId} (ref ${transfer.reference})`,
      transactionPrefix: "WLG",
    });
    const updated = await tx.depositTransaction.update({
      where: { id: fresh.id },
      data: {
        status: "auto_approved",
        approvedAt: new Date(),
        note: `tmnRef:${transfer.reference} | from:${transfer.senderMobile || "-"}`,
      },
    });
    let promotion = null;
    try { promotion = await require("./promotion.service").applyDepositPromotion(tx, updated); } catch (_e) { promotion = null; }
    try {
      await require("./systemAudit.service").logSystemEvent({
        tx, siteId: updated.siteId, userId: updated.userId,
        category: "deposit", action: "auto_credit", status: "success", channel: "truemoney",
        referenceType: "deposit", referenceId: updated.id, amount: updated.amount,
        metadata: { transactionId: updated.transactionId, ref: transfer.reference, from: transfer.senderMobile || null, bonus: promotion && promotion.bonusAmount },
      });
    } catch (_e) { /* noop */ }
    return { deposit: updated, credited: true, status: "auto_approved", wallet: movement.wallet, ledger: movement.ledger, transfer, promotion };
  });
}

/**
 * Try to reconcile a single pending deposit against recent TrueMoney transfers.
 * Returns { deposit, credited, status, reason?, ... }.
 */
async function reconcileDeposit({ depositId, userId, siteId }) {
  const deposit = await prisma.depositTransaction.findFirst({ where: { id: depositId, userId, siteId } });
  if (!deposit) { const e = new Error("Deposit not found"); e.statusCode = 404; throw e; }
  if (!["pending", "checking"].includes(deposit.status)) {
    const e = new Error("Deposit is not awaiting reconciliation"); e.statusCode = 400; throw e;
  }

  const config = await resolveConfig(siteId);
  const windowMin = Number((config && config.matchWindowMinutes) || DEFAULT_MATCH_WINDOW_MIN);
  const adapter = await buildAdapter(siteId, config || {});

  // Look at transfers around the deposit's creation time.
  const created = new Date(deposit.createdAt).getTime();
  const start = new Date(created - windowMin * 60000).toISOString().slice(0, 10);
  const end = new Date(created + windowMin * 60000 + 86400000).toISOString().slice(0, 10);

  let feed;
  try {
    feed = await adapter.fetchIncoming(start, end, 50);
  } catch (err) {
    return holdForReview(deposit, `provider_error:${err.message}`);
  }
  if (!feed || !feed.ok) return holdForReview(deposit, "feed_failed");

  const depAmount = Number(deposit.amount).toFixed(2);
  // Candidate = same exact amount, within the time window, ref not already used.
  const candidates = [];
  for (const t of feed.items || []) {
    if (Number(t.amount).toFixed(2) !== depAmount) continue;
    const tt = t.datetime ? new Date(t.datetime).getTime() : created;
    if (Math.abs(tt - created) > windowMin * 60000) continue;
    if (await refAlreadyUsed(siteId, t.reference, deposit.id)) continue;
    candidates.push({ t, delta: Math.abs(tt - created) });
  }
  if (candidates.length === 0) return holdForReview(deposit, "no_match");
  // Ambiguous: more than one unmatched transfer of the exact amount -> hold.
  if (candidates.length > 1) return holdForReview(deposit, "ambiguous_match");

  candidates.sort((a, b) => a.delta - b.delta);
  return creditMatched(deposit, candidates[0].t);
}

async function holdForReview(deposit, reason) {
  const updated = await prisma.depositTransaction.update({
    where: { id: deposit.id },
    data: { status: "checking", note: `hold:${reason}` },
  });
  return { deposit: updated, credited: false, status: "checking", reason };
}

/**
 * Member declares a TrueMoney transfer: create a pending deposit then attempt
 * an immediate reconciliation (the transfer may already be in the feed).
 */
async function declareAndReconcile({ userId, siteId, amount }) {
  const amt = assertPositiveAmount(amount);
  const deposit = await prisma.depositTransaction.create({
    data: {
      siteId,
      transactionId: transactionId("PGD"),
      userId,
      amount: amt,
      channel: "truemoney",
      status: "pending",
    },
  });
  return reconcileDeposit({ depositId: deposit.id, userId, siteId });
}

/**
 * Batch reconcile all pending/checking TrueMoney deposits for a site (used by a
 * scheduled worker or an admin "reconcile now" button). Returns a summary.
 */
async function reconcilePending({ siteId, max = 50 }) {
  const pending = await prisma.depositTransaction.findMany({
    where: { siteId, channel: "truemoney", status: { in: ["pending", "checking"] } },
    orderBy: { createdAt: "asc" },
    take: max,
  });
  const results = { total: pending.length, credited: 0, held: 0, details: [] };
  for (const d of pending) {
    try {
      const r = await reconcileDeposit({ depositId: d.id, userId: d.userId, siteId });
      if (r.credited) results.credited += 1; else results.held += 1;
      results.details.push({ id: d.id, status: r.status, reason: r.reason || null });
    } catch (err) {
      results.held += 1;
      results.details.push({ id: d.id, status: "error", reason: err.message });
    }
  }
  return results;
}

module.exports = { declareAndReconcile, reconcileDeposit, reconcilePending, resolveConfig };
