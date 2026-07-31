// PromptPay QR deposit — no-gateway deposits. Members create an amount, get a
// scannable PromptPay QR (generated locally), transfer, and the backoffice
// approves. Config (PromptPay IDs, timer) lives in SiteSetting.metadata.promptpay
// so NO migration is needed. Receiving IDs rotate least-recently-used so payins
// spread evenly across the merchant's PromptPay accounts.

const prisma = require("../config/prisma");
const { promptPayPayload, sanitizeId } = require("../utils/promptpay");

// Optional: render the QR to a PNG data URL server-side (CSP-safe img-src data:).
// Loaded lazily so the service still works if qrcode isn't installed.
let QRCode = null;
try { QRCode = require("qrcode"); } catch (_e) { QRCode = null; }
async function renderQrDataUrl(payload) {
  if (!QRCode) return null;
  try { return await QRCode.toDataURL(payload, { width: 320, margin: 1 }); } catch (_e) { return null; }
}

const DEFAULT_TIMER_SECONDS = 600; // 10 minutes

function readConfig(setting) {
  const meta = (setting && setting.metadata && typeof setting.metadata === "object") ? setting.metadata : {};
  const pp = (meta.promptpay && typeof meta.promptpay === "object") ? meta.promptpay : {};
  const ids = Array.isArray(pp.ids) ? pp.ids.filter((x) => x && sanitizeId(x.id)) : [];
  return {
    enabled: pp.enabled !== false && ids.length > 0,
    merchantName: typeof pp.merchantName === "string" && pp.merchantName.trim() ? pp.merchantName.trim() : "",
    note: typeof pp.note === "string" ? pp.note : "สแกน QR เพื่อโอนผ่านแอปธนาคาร แล้วรอระบบยืนยัน",
    timerSeconds: Number(pp.timerSeconds) > 0 ? Number(pp.timerSeconds) : DEFAULT_TIMER_SECONDS,
    ids: ids.map((x) => ({ id: sanitizeId(x.id), label: String(x.label || "").trim(), lastUsedAt: Number(x.lastUsedAt) || 0 })),
  };
}

async function getConfig(siteId) {
  const setting = await prisma.siteSetting.findUnique({ where: { siteId } });
  return readConfig(setting);
}

async function saveConfig(siteId, input) {
  const setting = await prisma.siteSetting.findUnique({ where: { siteId } });
  const meta = (setting && setting.metadata && typeof setting.metadata === "object")
    ? JSON.parse(JSON.stringify(setting.metadata)) : {};
  const prev = readConfig(setting);
  const ids = Array.isArray(input.ids)
    ? input.ids.map((x, i) => {
        const cleanId = sanitizeId(x && x.id);
        const old = prev.ids.filter((p) => p.id === cleanId)[0];
        return { id: cleanId, label: String((x && x.label) || "").trim(), lastUsedAt: (old && old.lastUsedAt) || 0 };
      }).filter((x) => x.id)
    : prev.ids;
  meta.promptpay = {
    enabled: input.enabled !== false,
    merchantName: String(input.merchantName || prev.merchantName || "").trim(),
    note: String(input.note != null ? input.note : prev.note),
    timerSeconds: Number(input.timerSeconds) > 0 ? Number(input.timerSeconds) : prev.timerSeconds,
    ids,
  };
  await prisma.siteSetting.upsert({
    where: { siteId },
    update: { metadata: meta },
    create: { siteId, metadata: meta },
  });
  return readConfig({ metadata: meta });
}

// Pick the least-recently-used PromptPay id (spreads payins evenly), then stamp
// its lastUsedAt = now and persist. Returns the chosen {id,label}.
async function pickReceivingId(siteId) {
  const setting = await prisma.siteSetting.findUnique({ where: { siteId } });
  const cfg = readConfig(setting);
  if (!cfg.ids.length) return null;
  const sorted = cfg.ids.slice().sort((a, b) => (a.lastUsedAt || 0) - (b.lastUsedAt || 0));
  const chosen = sorted[0];
  const meta = (setting && setting.metadata && typeof setting.metadata === "object")
    ? JSON.parse(JSON.stringify(setting.metadata)) : {};
  if (!meta.promptpay || typeof meta.promptpay !== "object") meta.promptpay = {};
  meta.promptpay.ids = cfg.ids.map((x) => (x.id === chosen.id ? { ...x, lastUsedAt: Date.now() } : x));
  await prisma.siteSetting.upsert({ where: { siteId }, update: { metadata: meta }, create: { siteId, metadata: meta } });
  return { id: chosen.id, label: chosen.label };
}

// Build the note-JSON marker stored on the DepositTransaction (NO migration).
function buildMarker({ payload, promptPayId, promptPayLabel, merchantName, amount, expiresAt }) {
  return JSON.stringify({ kind: "promptpay_qr", payload, promptPayId, promptPayLabel, merchantName, amount, expiresAt });
}
function parseMarker(note) {
  try { const m = JSON.parse(note); return (m && m.kind === "promptpay_qr") ? m : null; } catch (_e) { return null; }
}

// Create a PromptPay QR deposit: pick a receiving id, build the payload, store a
// pending DepositTransaction with the marker + expiry. Returns { deposit, qr }.
// Anti-abuse: how many QR creates a member may make within the rolling window,
// and how long they must wait after hitting the cap (กันสายป่วน).
const QR_CREATE_MAX = 2;                    // creates allowed per window
const QR_CREATE_WINDOW_MS = 30 * 60 * 1000; // 30 minutes

async function createQrDeposit(userId, siteId, { amount, bankAccountId }) {
  const cfg = await getConfig(siteId);
  if (!cfg.enabled) { const e = new Error("ยังไม่เปิดใช้งานฝากผ่าน PromptPay QR"); e.statusCode = 400; throw e; }
  const amt = Number(amount);
  if (!Number.isFinite(amt) || amt <= 0) { const e = new Error("จำนวนเงินไม่ถูกต้อง"); e.statusCode = 400; throw e; }

  // The member must have at least one APPROVED bank account before depositing:
  // an unapproved (pending) account means the name/phone are not yet verified,
  // so an incoming transfer can't be reliably matched to this member.
  const approvedAcct = await prisma.userBankAccount.count({
    where: { userId, siteId, status: "approved" },
  });
  if (approvedAcct < 1) {
    const e = new Error("บัญชีของคุณยังรอแอดมินอนุมัติ กรุณารอการอนุมัติก่อนทำรายการฝาก");
    e.statusCode = 403;
    throw e;
  }

  // Rate-limit QR creation (กันสายป่วน): max QR_CREATE_MAX per rolling window.
  // Counts this member's promptpay-qr rows created in the window regardless of
  // status (creating + cancelling repeatedly still counts).
  const since = new Date(Date.now() - QR_CREATE_WINDOW_MS);
  const recentCount = await prisma.depositTransaction.count({
    where: { siteId, userId, channel: "promptpay-qr", createdAt: { gte: since } },
  });
  if (recentCount >= QR_CREATE_MAX) {
    const e = new Error("สร้าง QR ครบจำนวนแล้ว กรุณารอสักครู่ (~30 นาที) หรือติดต่อแอดมิน");
    e.statusCode = 429;
    throw e;
  }

  // Auto-clean this member's stale QR requests so they never pile up:
  // 1) expire anything past its timer, 2) cancel any still-pending QR (1 active
  // QR per member — creating a new one supersedes the old). This fixes "ยอดเก่า
  // ไม่ยกเลิกเอง" and "รอบสองไม่มีข้อมูลตามมา".
  await sweepExpired(siteId);
  await prisma.depositTransaction.updateMany({
    where: { siteId, userId, channel: "promptpay-qr", status: "pending" },
    data: { status: "auto_rejected", rejectReason: "สร้างยอดใหม่แทน (ยกเลิกอัตโนมัติ)" },
  });

  const receiving = await pickReceivingId(siteId);
  if (!receiving) { const e = new Error("ยังไม่ได้ตั้งค่าพร้อมเพย์รับเงิน"); e.statusCode = 400; throw e; }

  const payload = promptPayPayload(receiving.id, amt);
  const expiresAt = new Date(Date.now() + cfg.timerSeconds * 1000).toISOString();
  const merchantName = cfg.merchantName;
  const note = buildMarker({ payload, promptPayId: receiving.id, promptPayLabel: receiving.label, merchantName, amount: amt.toFixed(2), expiresAt });

  // Validate the member's chosen source bank account belongs to them.
  let srcId = null;
  if (bankAccountId) {
    const acct = await prisma.userBankAccount.findFirst({ where: { id: bankAccountId, userId, siteId }, select: { id: true } });
    srcId = acct ? acct.id : null;
  }

  const deposit = await prisma.depositTransaction.create({
    data: {
      siteId,
      transactionId: "PPQ" + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 6).toUpperCase(),
      userId,
      amount: amt.toFixed(2),
      channel: "promptpay-qr",
      bankAccountId: srcId,
      note,
      status: "pending",
    },
  });

  const qrDataUrl = await renderQrDataUrl(payload);
  return {
    deposit: { id: deposit.id, transactionId: deposit.transactionId, amount: amt.toFixed(2), status: deposit.status },
    qr: { payload, qrDataUrl, promptPayId: receiving.id, promptPayLabel: receiving.label, merchantName, amount: amt.toFixed(2), expiresAt, note: cfg.note },
  };
}

// Lazily expire pending promptpay-qr deposits past their expiresAt. Returns count.
async function sweepExpired(siteId) {
  const rows = await prisma.depositTransaction.findMany({
    where: { siteId, channel: "promptpay-qr", status: "pending" },
    select: { id: true, note: true },
  });
  const now = Date.now();
  let expired = 0;
  for (const r of rows) {
    const m = parseMarker(r.note);
    if (m && m.expiresAt && new Date(m.expiresAt).getTime() < now) {
      await prisma.depositTransaction.update({ where: { id: r.id }, data: { status: "auto_rejected", rejectReason: "หมดเวลาชำระ (QR expired)" } });
      expired += 1;
    }
  }
  return expired;
}

// Member cancels their own pending QR (real backend cancel so an admin can no
// longer approve it after the member pressed "ยกเลิก"). Returns cancelled count.
async function cancelMyPendingQr(userId, siteId) {
  const r = await prisma.depositTransaction.updateMany({
    where: { siteId, userId, channel: "promptpay-qr", status: "pending" },
    data: { status: "auto_rejected", rejectReason: "ผู้ใช้กดยกเลิก" },
  });
  return r.count || 0;
}

// Member polls their latest QR deposit status (also sweeps expiry first).
async function getMyQrStatus(userId, siteId) {
  await sweepExpired(siteId);
  const dep = await prisma.depositTransaction.findFirst({
    where: { siteId, userId, channel: "promptpay-qr" },
    orderBy: { createdAt: "desc" },
  });
  if (!dep) return { deposit: null };
  const m = parseMarker(dep.note) || {};
  const qrDataUrl = (dep.status === "pending" && m.payload) ? await renderQrDataUrl(m.payload) : null;
  return {
    deposit: {
      id: dep.id, transactionId: dep.transactionId, amount: String(dep.amount), status: dep.status,
      expiresAt: m.expiresAt || null, payload: m.payload || null, qrDataUrl, promptPayId: m.promptPayId || null,
      merchantName: m.merchantName || null,
    },
  };
}

module.exports = {
  getConfig,
  saveConfig,
  createQrDeposit,
  cancelMyPendingQr,
  sweepExpired,
  getMyQrStatus,
  __parseMarker: parseMarker,
};
