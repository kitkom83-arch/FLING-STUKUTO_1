"use strict";

const crypto = require("crypto");
const prisma = require("../../config/prisma");
const { createWalletMovement } = require("../wallet.service");
const { toDecimal } = require("../../utils/money");
const { parse, senderAllowed, parseWebhookAmount } = require("./parser");

const DEFAULT_MATCH_WINDOW_MIN = 180; // deposit must be within +/- window of SMS
const SIGNATURE_DRIFT_MIN = 10;

// ---- HMAC (per-device signing) --------------------------------------------
function signaturePayload(timestamp, nonce, rawBody) {
  return `${timestamp}.${nonce}.${rawBody}`;
}
function signRequest(secret, timestamp, nonce, rawBody) {
  return crypto.createHmac("sha256", secret).update(signaturePayload(timestamp, nonce, rawBody), "utf8").digest("hex");
}
function timingSafeEqualHex(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const bufA = Buffer.from(a, "hex");
  const bufB = Buffer.from(b, "hex");
  if (bufA.length !== bufB.length || bufA.length === 0) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}
function bodyHashOf(text) {
  return crypto.createHash("sha256").update(String(text), "utf8").digest("hex");
}

// ---- Device enrollment / auth ---------------------------------------------
async function enrollDevice({ siteId, name, appVersion }) {
  const secret = crypto.randomBytes(32).toString("hex");
  const device = await prisma.bankSmsDevice.create({
    data: { siteId, name: String(name || "device").slice(0, 120), appVersion: appVersion || null, secret, status: "PENDING" },
  });
  // Return the secret ONCE (device stores it; server keeps it for verify).
  return { deviceId: device.id, secret, status: device.status };
}

async function heartbeat({ siteId, deviceId }) {
  const device = await prisma.bankSmsDevice.findFirst({ where: { id: deviceId, siteId } });
  if (!device) { const e = new Error("Unknown device"); e.statusCode = 401; throw e; }
  const updated = await prisma.bankSmsDevice.update({ where: { id: device.id }, data: { lastHeartbeat: new Date() } });
  return { deviceId: updated.id, status: updated.status, lastHeartbeat: updated.lastHeartbeat };
}

// Verify an HMAC-signed request. Returns the device or throws.
async function verifySignedRequest({ siteId, deviceId, timestamp, nonce, signature, rawBody }) {
  if (!timestamp || !nonce || !signature || !deviceId) { const e = new Error("Missing signature headers"); e.statusCode = 401; throw e; }
  const ts = Date.parse(timestamp);
  if (Number.isNaN(ts)) { const e = new Error("Invalid timestamp"); e.statusCode = 401; throw e; }
  if (Math.abs(Date.now() - ts) > SIGNATURE_DRIFT_MIN * 60000) { const e = new Error("Timestamp outside allowed drift"); e.statusCode = 401; throw e; }
  const device = await prisma.bankSmsDevice.findFirst({ where: { id: deviceId, siteId } });
  if (!device) { const e = new Error("Unknown device"); e.statusCode = 401; throw e; }
  if (device.status === "REVOKED") { const e = new Error("Device revoked"); e.statusCode = 401; throw e; }
  const expected = signRequest(device.secret, timestamp, nonce, rawBody || "");
  if (!timingSafeEqualHex(expected, signature)) { const e = new Error("Invalid signature"); e.statusCode = 401; throw e; }
  return device;
}

// ---- Deposit matching ------------------------------------------------------
// Find pending PG77 deposits matching amount within the time window.
async function findMatchableDeposits({ siteId, amount, notBefore, notAfter }) {
  return prisma.depositTransaction.findMany({
    where: {
      siteId,
      status: { in: ["pending", "checking"] },
      amount: toDecimal(amount).toFixed(2),
      createdAt: { gte: notBefore, lte: notAfter },
    },
    orderBy: { createdAt: "asc" },
  });
}

// Credit a matched deposit atomically (idempotent, re-checks state).
async function creditMatched(deposit, event) {
  return prisma.$transaction(async (tx) => {
    const fresh = await tx.depositTransaction.findUnique({ where: { id: deposit.id } });
    if (!fresh || !["pending", "checking"].includes(fresh.status)) {
      const e = new Error("Deposit already processed"); e.statusCode = 409; throw e;
    }
    const movement = await createWalletMovement({
      tx, userId: fresh.userId, siteId: fresh.siteId, type: "deposit", amount: fresh.amount,
      referenceType: "deposit", referenceId: fresh.id, createdByType: "system", createdById: null,
      note: `Bank SMS auto-approved ${fresh.transactionId} (${event.bankCode} x${event.accountLast4 || "----"})`,
      transactionPrefix: "WLG",
    });
    const updated = await tx.depositTransaction.update({
      where: { id: fresh.id },
      data: { status: "auto_approved", approvedAt: new Date(), note: `bankSms:${event.id} | ${event.bankCode} x${event.accountLast4 || "----"}` },
    });
    let promotion = null;
    try { promotion = await require("../promotion.service").applyDepositPromotion(tx, updated); } catch (_e) { promotion = null; }
    try {
      await require("../systemAudit.service").logSystemEvent({
        tx, siteId: updated.siteId, userId: updated.userId, category: "deposit", action: "auto_credit",
        status: "success", channel: "bank_sms", referenceType: "deposit", referenceId: updated.id, amount: updated.amount,
        metadata: { transactionId: updated.transactionId, bankCode: event.bankCode, last4: event.accountLast4, eventId: event.id },
      });
    } catch (_e) { /* noop */ }
    return { deposit: updated, credited: true, promotion, ledger: movement.ledger, wallet: movement.wallet };
  });
}

// Match a stored HIGH-confidence event to a pending deposit.
// 0 candidates -> NO_MATCH; >1 -> AMBIGUOUS (manual); 1 -> AUTO credit.
async function matchEvent(event) {
  if (event.parseConfidence !== "HIGH" || !event.amountCents) {
    await prisma.bankSmsEvent.update({ where: { id: event.id }, data: { status: "NO_MATCH" } });
    return { status: "LOW_CONFIDENCE" };
  }
  const amount = event.amountCents / 100;
  const at = new Date(event.receivedAtDevice || event.createdAt).getTime();
  const notBefore = new Date(at - DEFAULT_MATCH_WINDOW_MIN * 60000);
  const notAfter = new Date(at + DEFAULT_MATCH_WINDOW_MIN * 60000);
  const candidates = await findMatchableDeposits({ siteId: event.siteId, amount, notBefore, notAfter });

  if (candidates.length === 0) {
    await prisma.bankSmsEvent.update({ where: { id: event.id }, data: { status: "NO_MATCH" } });
    return { status: "NO_MATCH" };
  }
  if (candidates.length > 1) {
    await prisma.bankSmsEvent.update({ where: { id: event.id }, data: { status: "AMBIGUOUS" } });
    return { status: "AMBIGUOUS", count: candidates.length };
  }
  const deposit = candidates[0];
  const result = await creditMatched(deposit, event);
  await prisma.bankSmsEvent.update({ where: { id: event.id }, data: { status: "MATCHED", matchedDepositId: deposit.id } });
  return { status: "MATCHED", depositId: deposit.id, credited: true, promotion: result.promotion };
}

// Match a MANUAL-confidence event WITHOUT crediting. Finds candidate deposits
// and parks the event for admin approval (Flow B / webhook). Never credits.
async function matchEventForApproval(event) {
  if (!event.amountCents) {
    await prisma.bankSmsEvent.update({ where: { id: event.id }, data: { status: "NO_MATCH" } });
    return { status: "NO_MATCH" };
  }
  const amount = event.amountCents / 100;
  const at = new Date(event.receivedAtDevice || event.createdAt).getTime();
  const notBefore = new Date(at - DEFAULT_MATCH_WINDOW_MIN * 60000);
  const notAfter = new Date(at + DEFAULT_MATCH_WINDOW_MIN * 60000);
  const candidates = await findMatchableDeposits({ siteId: event.siteId, amount, notBefore, notAfter });

  if (candidates.length === 0) {
    await prisma.bankSmsEvent.update({ where: { id: event.id }, data: { status: "NO_MATCH" } });
    return { status: "NO_MATCH" };
  }
  const status = candidates.length > 1 ? "AMBIGUOUS" : "AWAIT_APPROVAL";
  const data = { status };
  if (candidates.length === 1) data.matchedDepositId = candidates[0].id;
  await prisma.bankSmsEvent.update({ where: { id: event.id }, data });
  return { status, count: candidates.length, depositId: candidates.length === 1 ? candidates[0].id : null };
}

// ---- Ingestion -------------------------------------------------------------
// Generic webhook (Flow B). Raw text from any bank / LINE / forwarder. No HMAC
// (URL token is the auth). Best-effort parse, ALWAYS pending manual approval —
// never auto-credit even when matchMode is "auto" (auto only pre-selects the
// candidate; an admin still confirms).
async function ingestWebhookEvent({ siteId, webhook, text, bankCode, sender }) {
  const body = String(text || "").slice(0, 4000);
  if (!body.trim()) { const e = new Error("Empty webhook text"); e.statusCode = 422; throw e; }
  const hash = bodyHashOf(body);

  const dup = await prisma.bankSmsEvent.findUnique({ where: { bodyHash: hash } });
  if (dup) return { eventId: dup.id, status: dup.status, duplicate: true, matchStatus: dup.status };

  const parsed = parseWebhookAmount(body);
  const event = await prisma.bankSmsEvent.create({
    data: {
      siteId, source: "WEBHOOK", webhookId: webhook.id,
      bankCode: String(bankCode || "GENERIC").toUpperCase().slice(0, 20),
      sender: String(sender || webhook.label || "webhook").slice(0, 60),
      amountCents: parsed.amountCents, currency: "THB",
      accountLast4: parsed.accountLast4, bodyHash: hash, redactedBody: parsed.redactedBody,
      rawText: body, parseConfidence: "MANUAL", status: "PENDING",
      receivedAtDevice: new Date(),
    },
  });

  await prisma.bankSmsWebhook.update({ where: { id: webhook.id }, data: { lastSeen: new Date() } }).catch(() => {});

  // Find candidates for the admin, but NEVER auto-credit on webhook.
  const m = await matchEventForApproval(event);
  return { eventId: event.id, status: event.status, matchStatus: m.status, amount: parsed.amountCents != null ? parsed.amountCents / 100 : null, candidate: m.depositId || null };
}

// device is the verified device record. payload = validated event body.
async function ingestEvent({ siteId, device, payload }) {
  const account = await prisma.bankSmsAccount.findFirst({ where: { id: payload.bankAccountId, siteId } });
  if (!account) { const e = new Error("Unknown bankAccountId"); e.statusCode = 422; throw e; }
  if (account.bankCode !== payload.bankCode) { const e = new Error("bankCode does not match account"); e.statusCode = 422; throw e; }
  if (account.deviceId && account.deviceId !== device.id) { const e = new Error("Device is not bound to this bank account"); e.statusCode = 422; throw e; }

  const parsed = parse(payload.bankCode, payload.body);
  const hash = bodyHashOf(payload.body);

  // Dedupe by bodyHash (globally unique).
  const dup = await prisma.bankSmsEvent.findUnique({ where: { bodyHash: hash } });
  if (dup) return { eventId: dup.id, status: dup.status, duplicate: true, matchStatus: dup.status, parseConfidence: dup.parseConfidence };

  // Spoof defence: unexpected sender -> store but never auto-credit.
  const spoof = !senderAllowed(payload.bankCode, payload.sender, account);
  const receivedAtDevice = payload.receivedAtDevice ? new Date(payload.receivedAtDevice) : new Date();

  const event = await prisma.bankSmsEvent.create({
    data: {
      siteId, source: "SMS", deviceId: device.id, bankAccountId: account.id, bankCode: payload.bankCode,
      sender: String(payload.sender).slice(0, 60), amountCents: parsed.amountCents, currency: payload.currency || "THB",
      accountLast4: parsed.accountLast4, bodyHash: hash, redactedBody: parsed.redactedBody,
      parseConfidence: spoof ? "LOW" : parsed.parseConfidence,
      status: spoof ? "SPOOF" : "PENDING", receivedAtDevice,
    },
  });

  // Auto-credit only when ACTIVE and matchMode="auto". matchMode="manual" parks
  // matched events for admin approval instead of crediting.
  let matchStatus = event.status;
  if (!spoof && account.status === "ACTIVE") {
    const m = account.matchMode === "auto" ? await matchEvent(event) : await matchEventForApproval(event);
    matchStatus = m.status;
  } else if (!spoof) {
    matchStatus = "SHADOW"; // parsed but not credited (test mode)
  }
  return { eventId: event.id, status: event.status, matchStatus, parseConfidence: event.parseConfidence, spoof };
}

// ---- Admin ops -------------------------------------------------------------
function publicDevice(d) {
  return { id: d.id, name: d.name, status: d.status, appVersion: d.appVersion, lastHeartbeat: d.lastHeartbeat, createdAt: d.createdAt };
}
function publicAccount(a) {
  return { id: a.id, bankCode: a.bankCode, accountAlias: a.accountAlias, accountLast4: a.accountLast4, allowedSender: a.allowedSender, status: a.status, matchMode: a.matchMode, deviceId: a.deviceId, deviceName: a.device ? a.device.name : null };
}
function publicEvent(e) {
  return {
    id: e.id, source: e.source, bankCode: e.bankCode, sender: e.sender, amount: e.amountCents != null ? e.amountCents / 100 : null,
    accountLast4: e.accountLast4, parseConfidence: e.parseConfidence, status: e.status, matchedDepositId: e.matchedDepositId,
    redactedBody: e.redactedBody, rawText: e.rawText, receivedAtDevice: e.receivedAtDevice, createdAt: e.createdAt,
  };
}
function publicWebhook(w, origin) {
  const base = (origin || "").replace(/\/$/, "");
  return {
    id: w.id, label: w.label, token: w.token, matchMode: w.matchMode, status: w.status,
    url: base ? `${base}/api/bank-sms/hook/${w.token}` : `/api/bank-sms/hook/${w.token}`,
    lastSeen: w.lastSeen, createdAt: w.createdAt,
  };
}

async function listDevices(siteId) {
  const rows = await prisma.bankSmsDevice.findMany({ where: { siteId }, orderBy: { createdAt: "desc" }, take: 100 });
  return { rows: rows.map(publicDevice) };
}
async function setDeviceStatus({ siteId, id, status }) {
  const allowed = ["PENDING", "ACTIVE", "REVOKED"];
  if (!allowed.includes(status)) { const e = new Error("Invalid device status"); e.statusCode = 400; throw e; }
  const d = await prisma.bankSmsDevice.findFirst({ where: { id, siteId } });
  if (!d) { const e = new Error("Device not found"); e.statusCode = 404; throw e; }
  const updated = await prisma.bankSmsDevice.update({ where: { id: d.id }, data: { status } });
  return publicDevice(updated);
}

async function listAccounts(siteId) {
  const rows = await prisma.bankSmsAccount.findMany({ where: { siteId }, include: { device: true }, orderBy: { createdAt: "desc" }, take: 100 });
  return { rows: rows.map(publicAccount) };
}
async function createAccount({ siteId, body }) {
  const bankCode = String(body.bankCode || "").toUpperCase();
  if (!["KBANK", "SCB"].includes(bankCode)) { const e = new Error("bankCode must be KBANK or SCB"); e.statusCode = 400; throw e; }
  const last4 = String(body.accountLast4 || "").replace(/\D/g, "").slice(-4);
  if (last4.length !== 4) { const e = new Error("accountLast4 must be 4 digits"); e.statusCode = 400; throw e; }
  const created = await prisma.bankSmsAccount.create({
    data: {
      siteId, bankCode, accountAlias: String(body.accountAlias || bankCode + " " + last4).slice(0, 120),
      accountLast4: last4, allowedSender: body.allowedSender ? String(body.allowedSender).slice(0, 60) : null,
      deviceId: body.deviceId || null, status: ["PENDING", "SHADOW", "ACTIVE", "RETIRED"].includes(body.status) ? body.status : "SHADOW",
      matchMode: body.matchMode === "auto" ? "auto" : "manual",
    },
    include: { device: true },
  });
  return publicAccount(created);
}
async function updateAccount({ siteId, id, body }) {
  const a = await prisma.bankSmsAccount.findFirst({ where: { id, siteId } });
  if (!a) { const e = new Error("Account not found"); e.statusCode = 404; throw e; }
  const data = {};
  if (body.accountAlias !== undefined) data.accountAlias = String(body.accountAlias).slice(0, 120);
  if (body.allowedSender !== undefined) data.allowedSender = body.allowedSender ? String(body.allowedSender).slice(0, 60) : null;
  if (body.deviceId !== undefined) data.deviceId = body.deviceId || null;
  if (body.status !== undefined && ["PENDING", "SHADOW", "ACTIVE", "RETIRED"].includes(body.status)) data.status = body.status;
  if (body.matchMode !== undefined && ["auto", "manual"].includes(body.matchMode)) data.matchMode = body.matchMode;
  const updated = await prisma.bankSmsAccount.update({ where: { id: a.id }, data, include: { device: true } });
  return publicAccount(updated);
}
async function removeAccount({ siteId, id }) {
  const a = await prisma.bankSmsAccount.findFirst({ where: { id, siteId } });
  if (!a) { const e = new Error("Account not found"); e.statusCode = 404; throw e; }
  await prisma.bankSmsAccount.delete({ where: { id: a.id } });
  return { deleted: true, id };
}

async function listEvents({ siteId, query = {} }) {
  const where = { siteId };
  if (query.status) where.status = String(query.status);
  const rows = await prisma.bankSmsEvent.findMany({ where, orderBy: { createdAt: "desc" }, take: Math.min(Number(query.limit || 100), 200) });
  const counts = await prisma.bankSmsEvent.groupBy({ by: ["status"], where: { siteId }, _count: true });
  const summary = { total: rows.length };
  for (const c of counts) summary[c.status] = c._count;
  return { summary, rows: rows.map(publicEvent) };
}

// Admin manual review: approve an unmatched event against a specific deposit, or reject.
async function reviewEvent({ siteId, eventId, action, depositId }) {
  const event = await prisma.bankSmsEvent.findFirst({ where: { id: eventId, siteId } });
  if (!event) { const e = new Error("Event not found"); e.statusCode = 404; throw e; }
  if (action === "REJECT") {
    const updated = await prisma.bankSmsEvent.update({ where: { id: event.id }, data: { status: "NO_MATCH" } });
    return { status: updated.status };
  }
  // APPROVE against a chosen pending deposit (fall back to the matched candidate).
  const targetDepositId = depositId || event.matchedDepositId;
  if (!targetDepositId) { const e = new Error("depositId is required"); e.statusCode = 400; throw e; }
  const deposit = await prisma.depositTransaction.findFirst({ where: { id: targetDepositId, siteId } });
  if (!deposit) { const e = new Error("Deposit not found"); e.statusCode = 404; throw e; }
  if (!["pending", "checking"].includes(deposit.status)) { const e = new Error("Deposit is not pending"); e.statusCode = 400; throw e; }
  const result = await creditMatched(deposit, event);
  await prisma.bankSmsEvent.update({ where: { id: event.id }, data: { status: "MATCHED", matchedDepositId: deposit.id } });
  return { status: "MATCHED", depositId: deposit.id, credited: true, promotion: result.promotion };
}

// ---- Webhook (Flow B) admin CRUD ------------------------------------------
function newWebhookToken() {
  return crypto.randomBytes(24).toString("base64url");
}

// Resolve an ACTIVE webhook from its URL token (ingest auth). Returns null if
// unknown/revoked so the caller can 404 without leaking existence.
async function resolveWebhookByToken(token) {
  if (!token) return null;
  const w = await prisma.bankSmsWebhook.findUnique({ where: { token: String(token) } });
  if (!w || w.status !== "ACTIVE") return null;
  return w;
}

async function listWebhooks({ siteId, origin }) {
  const rows = await prisma.bankSmsWebhook.findMany({ where: { siteId }, orderBy: { createdAt: "desc" }, take: 100 });
  return { rows: rows.map((w) => publicWebhook(w, origin)) };
}
async function createWebhook({ siteId, body, origin }) {
  const label = String((body && body.label) || "Webhook").slice(0, 120);
  const matchMode = body && body.matchMode === "auto" ? "auto" : "manual";
  const created = await prisma.bankSmsWebhook.create({ data: { siteId, label, token: newWebhookToken(), matchMode } });
  return publicWebhook(created, origin);
}
async function updateWebhook({ siteId, id, body, origin }) {
  const w = await prisma.bankSmsWebhook.findFirst({ where: { id, siteId } });
  if (!w) { const e = new Error("Webhook not found"); e.statusCode = 404; throw e; }
  const data = {};
  if (body.label !== undefined) data.label = String(body.label).slice(0, 120);
  if (body.matchMode !== undefined && ["auto", "manual"].includes(body.matchMode)) data.matchMode = body.matchMode;
  if (body.status !== undefined && ["ACTIVE", "REVOKED"].includes(body.status)) data.status = body.status;
  if (body.rotateToken === true) data.token = newWebhookToken();
  const updated = await prisma.bankSmsWebhook.update({ where: { id: w.id }, data });
  return publicWebhook(updated, origin);
}
async function removeWebhook({ siteId, id }) {
  const w = await prisma.bankSmsWebhook.findFirst({ where: { id, siteId } });
  if (!w) { const e = new Error("Webhook not found"); e.statusCode = 404; throw e; }
  await prisma.bankSmsWebhook.delete({ where: { id: w.id } });
  return { deleted: true, id };
}

module.exports = {
  // device / auth
  enrollDevice, heartbeat, verifySignedRequest, signRequest, bodyHashOf,
  // ingestion + match
  ingestEvent, ingestWebhookEvent, matchEvent, matchEventForApproval,
  // webhook (Flow B)
  resolveWebhookByToken, listWebhooks, createWebhook, updateWebhook, removeWebhook,
  // admin
  listDevices, setDeviceStatus, listAccounts, createAccount, updateAccount, removeAccount, listEvents, reviewEvent,
  publicDevice, publicAccount, publicEvent, publicWebhook,
};
