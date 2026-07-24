"use strict";

const prisma = require("../config/prisma");
const { assertPositiveAmount } = require("../utils/money");
const { transactionId } = require("../utils/ids");
const { createWalletMovement } = require("./wallet.service");
const authProviderService = require("./authProvider.service");
const { createOmiseAdapter } = require("../adapters/omise/OmiseAdapter");
const env = require("../config/env");

/**
 * Omise (Opn Payments) PromptPay QR auto-deposit.
 *
 * 1) createDeposit -> create an Omise charge (source=promptpay) -> store the
 *    chargeId + QR image on the pending deposit -> return the QR to the member.
 * 2) The member scans the QR and pays. Omise sends a "charge.complete" webhook.
 * 3) On webhook (or a manual poll) we RETRIEVE the charge and credit ONLY when
 *    status === "successful" and amount matches. FAIL-CLOSED otherwise.
 *
 * Idempotency: the chargeId is stored on the deposit (note "omiseCharge:<id>")
 * and the deposit only credits from pending/checking inside one transaction;
 * the wallet ledger row has a unique transactionId.
 */

const PROVIDER = "omise";

async function resolveConfig(siteId) {
  const active = await authProviderService.isActive(siteId, PROVIDER);
  if (!active) return null;
  const cfg = await authProviderService.getConfig(siteId, PROVIDER);
  return cfg.publicConfig || {};
}

async function buildAdapter(siteId, config) {
  const runtimeMode = String(process.env.OMISE_MODE || (env.omise && env.omise.mode) || "mock").toLowerCase();
  if (config && runtimeMode === "live") {
    const secret = await authProviderService.getSecret(siteId, PROVIDER);
    if (secret) return createOmiseAdapter({ mode: "live", secretKey: secret, qrExpiryMinutes: config.qrExpiryMinutes });
  }
  return createOmiseAdapter({ mode: "mock", qrExpiryMinutes: (config && config.qrExpiryMinutes) || 0 });
}

// Find the deposit tied to an Omise chargeId (stored in note).
async function findDepositByCharge(siteId, chargeId) {
  return prisma.depositTransaction.findFirst({
    where: { siteId, channel: "omise_promptpay", note: { contains: `omiseCharge:${chargeId}` } },
  });
}

/**
 * Member creates a PromptPay deposit: create charge + return QR.
 * Returns { deposit, chargeId, qrImageUri, status }.
 */
async function createCharge({ userId, siteId, amount }) {
  const active = await authProviderService.isActive(siteId, PROVIDER);
  if (!active) { const e = new Error("Omise PromptPay ยังไม่เปิดใช้งาน"); e.statusCode = 400; throw e; }
  const amt = assertPositiveAmount(amount);
  const config = await resolveConfig(siteId);
  const adapter = await buildAdapter(siteId, config);

  const amountSatang = Math.round(Number(amt) * 100);
  const charge = await adapter.createPromptPayCharge({ amountSatang, metadata: { userId } });
  if (!charge.ok) { const e = new Error(charge.error && charge.error.message || "สร้าง QR ไม่สำเร็จ"); e.statusCode = 400; e.reason = charge.error && charge.error.code; throw e; }

  const deposit = await prisma.depositTransaction.create({
    data: {
      siteId, transactionId: transactionId("PGD"), userId, amount: amt,
      channel: "omise_promptpay", status: "pending",
      slipFileUrl: charge.qrImageUri || null,
      note: `omiseCharge:${charge.id}`,
    },
  });
  return { deposit, chargeId: charge.id, qrImageUri: charge.qrImageUri, status: "pending" };
}

// Verify an Omise charge and credit the matching deposit if successful.
async function verifyAndCredit(siteId, chargeId) {
  const deposit = await findDepositByCharge(siteId, chargeId);
  if (!deposit) return { ok: true, matched: false, reason: "no_deposit" };
  if (!["pending", "checking"].includes(deposit.status)) return { ok: true, matched: true, credited: false, reason: "already_processed" };

  const config = await resolveConfig(siteId);
  const adapter = await buildAdapter(siteId, config);
  const charge = await adapter.retrieveCharge(chargeId);
  if (!charge.ok) return holdForReview(deposit, `retrieve_failed:${charge.error && charge.error.code}`);

  if (charge.status !== "successful") {
    if (charge.status === "failed" || charge.status === "expired") {
      const updated = await prisma.depositTransaction.update({
        where: { id: deposit.id }, data: { status: "auto_rejected", rejectReason: `omise_${charge.status}:${charge.failureCode || ""}` },
      });
      return { ok: true, matched: true, credited: false, status: "auto_rejected", deposit: updated };
    }
    // still pending -> leave as-is, wait for the next webhook.
    return { ok: true, matched: true, credited: false, status: deposit.status, reason: "still_pending" };
  }

  // amount must match (satang).
  const expectSatang = Math.round(Number(deposit.amount) * 100);
  if (Number(charge.amountSatang) !== expectSatang) return holdForReview(deposit, "amount_mismatch");

  return prisma.$transaction(async (tx) => {
    const fresh = await tx.depositTransaction.findUnique({ where: { id: deposit.id } });
    if (!fresh || !["pending", "checking"].includes(fresh.status)) {
      return { ok: true, matched: true, credited: false, reason: "already_processed" };
    }
    const movement = await createWalletMovement({
      tx, userId: fresh.userId, siteId: fresh.siteId, type: "deposit", amount: fresh.amount,
      referenceType: "deposit", referenceId: fresh.id, createdByType: "system", createdById: null,
      note: `Omise PromptPay auto-approved ${fresh.transactionId} (charge ${chargeId})`,
      transactionPrefix: "WLG",
    });
    const updated = await tx.depositTransaction.update({
      where: { id: fresh.id },
      data: { status: "auto_approved", approvedAt: new Date(), note: `omiseCharge:${chargeId} | paid` },
    });
    let promotion = null;
    try { promotion = await require("./promotion.service").applyDepositPromotion(tx, updated); } catch (_e) { promotion = null; }
    try {
      await require("./systemAudit.service").logSystemEvent({
        tx, siteId: updated.siteId, userId: updated.userId,
        category: "deposit", action: "auto_credit", status: "success", channel: "omise_promptpay",
        referenceType: "deposit", referenceId: updated.id, amount: updated.amount,
        metadata: { transactionId: updated.transactionId, charge: chargeId, bonus: promotion && promotion.bonusAmount },
      });
    } catch (_e) { /* noop */ }
    return { ok: true, matched: true, credited: true, status: "auto_approved", deposit: updated, wallet: movement.wallet, ledger: movement.ledger, promotion };
  });
}

async function holdForReview(deposit, reason) {
  const updated = await prisma.depositTransaction.update({
    where: { id: deposit.id }, data: { status: "checking", note: `hold:${reason}` },
  });
  return { ok: true, matched: true, credited: false, status: "checking", reason, deposit: updated };
}

/**
 * Handle an Omise webhook event. We only act on "charge.complete"; the event
 * data contains the charge — but we RE-RETRIEVE it (never trust the event body
 * alone) before crediting.
 */
async function handleWebhook(siteId, event) {
  const active = await authProviderService.isActive(siteId, PROVIDER);
  if (!active) { const e = new Error("Omise not enabled"); e.statusCode = 400; throw e; }
  if (!event || event.object !== "event") return { ok: true, ignored: true };
  if (event.key !== "charge.complete") return { ok: true, ignored: true, key: event.key };
  const chargeId = event.data && event.data.id;
  if (!chargeId) return { ok: true, ignored: true, reason: "no_charge_id" };
  return verifyAndCredit(siteId, chargeId);
}

// Member/admin: poll a pending deposit's charge (fallback if webhook missed).
async function pollDeposit({ depositId, userId, siteId }) {
  const deposit = await prisma.depositTransaction.findFirst({ where: { id: depositId, userId, siteId } });
  if (!deposit) { const e = new Error("Deposit not found"); e.statusCode = 404; throw e; }
  const m = String(deposit.note || "").match(/omiseCharge:(\S+)/);
  if (!m) { const e = new Error("No Omise charge on this deposit"); e.statusCode = 400; throw e; }
  return verifyAndCredit(siteId, m[1]);
}

module.exports = { createCharge, verifyAndCredit, handleWebhook, pollDeposit, findDepositByCharge };
