"use strict";

const jwt = require("jsonwebtoken");
const prisma = require("../config/prisma");
const { transactionId } = require("../utils/ids");
const { assertPositiveAmount } = require("../utils/money");
const { createWalletMovement } = require("./wallet.service");
const authProviderService = require("./authProvider.service");
const { createVoucherAdapter, extractVoucherHash } = require("../adapters/truemoney/VoucherRedeemAdapter");
const env = require("../config/env");

/**
 * TrueMoney Webhook API auto-deposit.
 *
 * TrueMoney pushes a signed JWT (HS256) to our webhook URL for each incoming
 * transfer: { message: "<jwt>" }. The JWT payload contains event_type, amount
 * (in SATANG), sender_mobile, sender_name, transaction_id, received_time.
 *
 * Flow: verify signature -> store the transfer once (idempotent on
 * transaction_id) -> try to match a pending deposit by exact amount + time
 * window -> auto-credit atomically. Unmatched transfers stay stored so a later
 * deposit declaration can still reconcile. FAIL-CLOSED throughout.
 */

const PROVIDER = "truemoney_webhook";
const DEFAULT_MATCH_WINDOW_MIN = 120;
const DEFAULT_EVENT_TYPES = ["P2P", "MONEY_LINK", "DIRECT_TOPUP", "PROMPTPAY_IN"];

async function getConfig(siteId) {
  const cfg = await authProviderService.getConfig(siteId, PROVIDER);
  return cfg.publicConfig || {};
}

// Satang (integer) -> THB decimal string. amount:10000 => "100.00".
function satangToThb(satang) {
  const n = Number(satang);
  if (!Number.isFinite(n)) return null;
  return (n / 100).toFixed(2);
}

/**
 * Handle an incoming TrueMoney webhook. Verifies the JWT, stores the transfer,
 * and attempts reconciliation. Returns { ok, matched, credited?, ... }.
 * Throws (fail-closed) on missing config / bad signature.
 */
async function handleWebhook(siteId, body) {
  const active = await authProviderService.isActive(siteId, PROVIDER);
  if (!active) { const e = new Error("TrueMoney webhook is not enabled"); e.statusCode = 400; throw e; }

  const secret = await authProviderService.getSecret(siteId, PROVIDER);
  if (!secret) { const e = new Error("Webhook secret not configured"); e.statusCode = 400; throw e; }

  const token = body && body.message;
  if (!token || typeof token !== "string") { const e = new Error("Missing webhook message"); e.statusCode = 400; throw e; }

  // Verify + decode (HS256). Throws on bad signature -> fail-closed.
  let payload;
  try {
    payload = jwt.verify(token, secret, { algorithms: ["HS256"] });
  } catch (err) {
    const e = new Error("Invalid webhook signature"); e.statusCode = 401; e.reason = err.message; throw e;
  }

  const cfg = await getConfig(siteId);
  const allowedEvents = Array.isArray(cfg.eventTypes) && cfg.eventTypes.length ? cfg.eventTypes : DEFAULT_EVENT_TYPES;
  const eventType = String(payload.event_type || "");
  if (!allowedEvents.includes(eventType)) {
    // Not a credit event we handle; acknowledge but do nothing.
    return { ok: true, matched: false, ignored: true, eventType };
  }

  const ref = String(payload.transaction_id || "");
  if (!ref) { const e = new Error("Webhook missing transaction_id"); e.statusCode = 400; throw e; }
  const amountThb = satangToThb(payload.amount);
  if (amountThb == null) { const e = new Error("Webhook invalid amount"); e.statusCode = 400; throw e; }

  // Store the transfer once (idempotent). If it already exists, return early.
  let transfer;
  try {
    transfer = await prisma.walletIncomingTransfer.create({
      data: {
        siteId,
        provider: PROVIDER,
        providerRef: ref,
        eventType,
        amount: amountThb,
        senderMobile: payload.sender_mobile || null,
        senderName: payload.sender_name || null,
        channel: payload.channel || null,
        message: payload.message || null,
        receivedAt: payload.received_time ? new Date(payload.received_time) : new Date(),
        rawPayload: payload,
      },
    });
  } catch (err) {
    // Unique violation => duplicate webhook (idempotent). Load the existing row.
    if (err && err.code === "P2002") {
      transfer = await prisma.walletIncomingTransfer.findUnique({
        where: { siteId_provider_providerRef: { siteId, provider: PROVIDER, providerRef: ref } },
      });
      if (transfer && transfer.matched) return { ok: true, matched: true, duplicate: true, ref };
    } else {
      throw err;
    }
  }

  // Try to match this transfer to a pending deposit.
  const result = await tryMatchTransfer(siteId, transfer, cfg);
  return { ok: true, ref, ...result };
}

// Attempt to match one stored transfer to a pending TrueMoney deposit.
async function tryMatchTransfer(siteId, transfer, cfg) {
  if (transfer.matched) return { matched: true, credited: false, already: true };
  const windowMin = Number((cfg && cfg.matchWindowMinutes) || DEFAULT_MATCH_WINDOW_MIN);
  const tTime = transfer.receivedAt ? new Date(transfer.receivedAt).getTime() : Date.now();
  const amount = Number(transfer.amount).toFixed(2);

  // Candidate pending deposits: same channel, same exact amount, within window.
  const pendings = await prisma.depositTransaction.findMany({
    where: { siteId, channel: "truemoney_webhook", status: { in: ["pending", "checking"] } },
    orderBy: { createdAt: "asc" },
    take: 50,
  });
  const candidates = pendings.filter((d) => {
    if (Number(d.amount).toFixed(2) !== amount) return false;
    const dt = new Date(d.createdAt).getTime();
    return Math.abs(dt - tTime) <= windowMin * 60000;
  });
  if (candidates.length === 0) return { matched: false, credited: false, reason: "no_pending_match" };
  if (candidates.length > 1) return { matched: false, credited: false, reason: "ambiguous_deposit" };

  return creditFromTransfer(siteId, candidates[0], transfer);
}

// Credit a deposit from a matched transfer, atomically + idempotently.
async function creditFromTransfer(siteId, deposit, transfer) {
  return prisma.$transaction(async (tx) => {
    const fresh = await tx.depositTransaction.findUnique({ where: { id: deposit.id } });
    if (!fresh || !["pending", "checking"].includes(fresh.status)) {
      return { matched: false, credited: false, reason: "deposit_already_processed" };
    }
    const freshTransfer = await tx.walletIncomingTransfer.findUnique({ where: { id: transfer.id } });
    if (!freshTransfer || freshTransfer.matched) {
      return { matched: true, credited: false, reason: "transfer_already_matched" };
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
      note: `TrueMoney webhook auto-approved ${fresh.transactionId} (ref ${transfer.providerRef})`,
      transactionPrefix: "WLG",
    });
    const updatedDep = await tx.depositTransaction.update({
      where: { id: fresh.id },
      data: { status: "auto_approved", approvedAt: new Date(), note: `tmnwhRef:${transfer.providerRef} | from:${transfer.senderMobile || "-"}` },
    });
    await tx.walletIncomingTransfer.update({
      where: { id: transfer.id },
      data: { matched: true, depositId: fresh.id },
    });
    let promotion = null;
    try { promotion = await require("./promotion.service").applyDepositPromotion(tx, updatedDep); } catch (_e) { promotion = null; }
    try {
      await require("./systemAudit.service").logSystemEvent({
        tx, siteId: updatedDep.siteId, userId: updatedDep.userId,
        category: "deposit", action: "auto_credit", status: "success", channel: "truemoney_webhook",
        referenceType: "deposit", referenceId: updatedDep.id, amount: updatedDep.amount,
        metadata: { transactionId: updatedDep.transactionId, ref: transfer.providerRef, from: transfer.senderMobile || null, bonus: promotion && promotion.bonusAmount },
      });
    } catch (_e) { /* noop */ }
    return { matched: true, credited: true, depositId: fresh.id, wallet: movement.wallet, ledger: movement.ledger, promotion };
  });
}

/**
 * Member declares a TrueMoney (webhook) transfer: create a pending deposit,
 * then try to match any ALREADY-received unmatched transfer (webhook may have
 * arrived first). If none, the deposit waits for the incoming webhook.
 */
async function declareAndReconcile({ userId, siteId, amount }) {
  const amt = assertPositiveAmount(amount);
  const deposit = await prisma.depositTransaction.create({
    data: { siteId, transactionId: transactionId("PGD"), userId, amount: amt, channel: "truemoney_webhook", status: "pending" },
  });
  const cfg = await getConfig(siteId);
  const windowMin = Number((cfg && cfg.matchWindowMinutes) || DEFAULT_MATCH_WINDOW_MIN);
  const created = new Date(deposit.createdAt).getTime();
  const amountStr = Number(amt).toFixed(2);

  const unmatched = await prisma.walletIncomingTransfer.findMany({
    where: { siteId, provider: PROVIDER, matched: false, amount: amountStr },
    orderBy: { receivedAt: "asc" },
    take: 50,
  });
  const candidates = unmatched.filter((t) => {
    const tt = t.receivedAt ? new Date(t.receivedAt).getTime() : created;
    return Math.abs(tt - created) <= windowMin * 60000;
  });
  if (candidates.length === 1) {
    const r = await creditFromTransfer(siteId, deposit, candidates[0]);
    return { deposit: { ...deposit, status: r.credited ? "auto_approved" : deposit.status }, credited: Boolean(r.credited), status: r.credited ? "auto_approved" : "pending", ...r };
  }
  // 0 or ambiguous -> wait for the webhook / manual review.
  return { deposit, credited: false, status: "pending", reason: candidates.length > 1 ? "ambiguous_transfer" : "awaiting_transfer" };
}

/**
 * Redeem a TrueMoney gift voucher (ซองของขวัญ) link and credit its amount to
 * the member. The voucher redeem pushes money into OUR wallet; we then credit
 * the member for exactly the redeemed amount. Idempotent on the voucher hash
 * (a hash credits at most one member) + fail-closed on redeem failure.
 *
 * @param {object} p { userId, siteId, voucherInput } voucherInput = link or hash
 */
async function redeemVoucher({ userId, siteId, voucherInput }) {
  const active = await authProviderService.isActive(siteId, PROVIDER);
  if (!active) { const e = new Error("TrueMoney gift is not enabled"); e.statusCode = 400; throw e; }

  const hash = extractVoucherHash(voucherInput);
  if (!hash) { const e = new Error("ลิงก์ซองของขวัญไม่ถูกต้อง"); e.statusCode = 400; throw e; }

  // Idempotent: this voucher hash must not have credited a deposit before.
  const used = await prisma.walletIncomingTransfer.findFirst({
    where: { siteId, provider: PROVIDER, providerRef: `gift:${hash}` },
    select: { id: true, matched: true },
  });
  if (used) { const e = new Error("ซองนี้ถูกใช้ไปแล้ว"); e.statusCode = 409; throw e; }

  const cfg = await getConfig(siteId);
  const runtimeMode = String(process.env.TRUEMONEY_MODE || (env.truemoney && env.truemoney.mode) || "mock").toLowerCase();
  const adapter = createVoucherAdapter({
    mode: runtimeMode === "live" ? "live" : "mock",
    config: { mobile: cfg.mobile, giftBaseUrl: cfg.giftBaseUrl },
  });

  let result;
  try {
    result = await adapter.redeem(hash);
  } catch (err) {
    const e = new Error("redeem ซองไม่สำเร็จ"); e.statusCode = 400; e.reason = err.message; throw e;
  }
  if (!result || !result.ok) {
    const e = new Error((result && result.error && result.error.message) || "ซองไม่ถูกต้องหรือถูกใช้แล้ว");
    e.statusCode = 400; e.reason = result && result.error && result.error.code; throw e;
  }
  const amount = Number(result.amount);
  if (!Number.isFinite(amount) || amount <= 0) { const e = new Error("จำนวนเงินในซองไม่ถูกต้อง"); e.statusCode = 400; throw e; }

  // Create a deposit + credit atomically, recording the voucher hash so it can
  // never be redeemed twice.
  return prisma.$transaction(async (tx) => {
    const deposit = await tx.depositTransaction.create({
      data: { siteId, transactionId: transactionId("PGD"), userId, amount: amount.toFixed(2), channel: "truemoney_gift", status: "auto_approved", approvedAt: new Date(), note: `giftRef:${hash}` },
    });
    const movement = await createWalletMovement({
      tx, userId, siteId, type: "deposit", amount: amount.toFixed(2),
      referenceType: "deposit", referenceId: deposit.id, createdByType: "system", createdById: null,
      note: `TrueMoney gift redeemed ${deposit.transactionId} (voucher ${hash.slice(0, 8)}…)`,
      transactionPrefix: "WLG",
    });
    await tx.walletIncomingTransfer.create({
      data: {
        siteId, provider: PROVIDER, providerRef: `gift:${hash}`, eventType: "GIFT_VOUCHER",
        amount: amount.toFixed(2), senderName: result.ownerProfile || null, matched: true, depositId: deposit.id,
        rawPayload: { source: result.source, voucherHash: hash },
      },
    });
    try {
      await require("./systemAudit.service").logSystemEvent({
        tx, siteId, userId,
        category: "deposit", action: "auto_credit", status: "success", channel: "truemoney_gift",
        referenceType: "deposit", referenceId: deposit.id, amount: amount.toFixed(2),
        metadata: { transactionId: deposit.transactionId, voucher: hash.slice(0, 8), source: result.source },
      });
    } catch (_e) { /* noop */ }
    return { deposit, credited: true, status: "auto_approved", amount: amount.toFixed(2), wallet: movement.wallet, ledger: movement.ledger, source: result.source };
  });
}

module.exports = { handleWebhook, declareAndReconcile, tryMatchTransfer, redeemVoucher };
