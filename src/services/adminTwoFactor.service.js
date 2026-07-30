"use strict";

/**
 * adminTwoFactor.service.js
 * -------------------------
 * TOTP-based two-factor authentication (2FA) for admin accounts.
 *
 * Flow:
 *   1. setupTotp(admin)      -> generates a NEW secret, stores it ENCRYPTED in
 *                               `totpPendingSecret` (not yet active), returns the
 *                               otpauth URI + a QR data-URL for the authenticator app.
 *   2. confirmTotp(admin,tok)-> verifies the first 6-digit code against the pending
 *                               secret; on success promotes it to `totpSecret`,
 *                               sets twoFactorEnabled=true, method="totp", and
 *                               returns one-time backup codes (shown ONCE).
 *   3. verifyLoginTotp(admin,tok) -> used during login step 2. Accepts a valid TOTP
 *                               code OR one unused backup code.
 *   4. disableTotp(admin)    -> clears all 2FA fields.
 *
 * Secrets are encrypted at rest with secretStore (AES-256-GCM, key = APP_SECRET_KEY).
 * Backup codes are stored only as SHA-256 hashes.
 */

const crypto = require("crypto");
const otplib = require("otplib");
const qrcode = require("qrcode");
const prisma = require("../config/prisma");
const secretStore = require("../security/secretStore.service");
const authProviderService = require("./authProvider.service");
const { sendMessage } = require("../auth/providers/telegram/TelegramBotRecoveryProvider");

const ISSUER = "FLING STUKUTO Admin";
const BACKUP_CODE_COUNT = 8;

// --- Telegram 2FA in-memory stores (short-lived, per-process) ---
// Bind sessions: admin presses START in the bot to link their chatId.
const TG_BIND_TTL_MS = 10 * 60 * 1000;   // 10 min to press START
const TG_CODE_TTL_MS = 5 * 60 * 1000;    // 5 min to enter the login code
const TG_MAX_ATTEMPTS = 5;
const tgBindSessions = new Map(); // bindToken -> { adminId, siteId, createdAt }
const tgLoginCodes = new Map();   // adminId  -> { codeHash, expiresAt, attempts }

function tgPurgeExpired() {
  const now = Date.now();
  for (const [k, v] of tgBindSessions) if (now - v.createdAt > TG_BIND_TTL_MS) tgBindSessions.delete(k);
  for (const [k, v] of tgLoginCodes) if (now > v.expiresAt) tgLoginCodes.delete(k);
}
setInterval(tgPurgeExpired, 60 * 1000).unref?.();

function genNumericCode() {
  return String(crypto.randomInt(0, 1000000)).padStart(6, "0");
}
function hashLoginCode(adminId, code) {
  return crypto.createHash("sha256").update(`${adminId}:${String(code).trim()}`).digest("hex");
}

// otplib v13 API: generateSecret / generateURI / generate / verify (all async-safe).
// TOTP defaults: 6 digits, 30s period. verify() accepts a small window for clock drift.

function encryptSecret(secret) {
  return JSON.stringify(secretStore.encrypt(secret));
}

function decryptSecret(stored) {
  if (!stored) return "";
  try {
    const parsed = typeof stored === "string" ? JSON.parse(stored) : stored;
    return secretStore.decrypt(parsed);
  } catch (_e) {
    return "";
  }
}

function hashBackupCode(code) {
  return crypto.createHash("sha256").update(String(code).trim().toUpperCase()).digest("hex");
}

function generateBackupCodes() {
  const codes = [];
  for (let i = 0; i < BACKUP_CODE_COUNT; i += 1) {
    // 10 hex chars, grouped for readability e.g. "A1B2-C3D4E"
    const raw = crypto.randomBytes(5).toString("hex").toUpperCase();
    codes.push(`${raw.slice(0, 4)}-${raw.slice(4)}`);
  }
  return codes;
}

/**
 * Start TOTP enrollment: create a pending secret + QR to scan.
 */
async function setupTotp(admin) {
  const secret = await otplib.generateSecret(); // base32
  const label = admin.username || admin.id;
  const otpauth = otplib.generateURI({ strategy: "totp", issuer: ISSUER, label, secret });
  const qrDataUrl = await qrcode.toDataURL(otpauth, { margin: 1, width: 220 });

  await prisma.admin.update({
    where: { id: admin.id },
    data: { totpPendingSecret: encryptSecret(secret) },
  });

  return { otpauth, qrDataUrl, manualKey: secret };
}

/**
 * Confirm the pending secret with the first code. On success 2FA is enabled.
 * Returns the plaintext backup codes ONCE (caller must show + never store).
 */
async function confirmTotp(admin, token) {
  const fresh = await prisma.admin.findUnique({ where: { id: admin.id } });
  if (!fresh || !fresh.totpPendingSecret) {
    const err = new Error("ยังไม่ได้เริ่มตั้งค่า 2FA");
    err.statusCode = 400;
    throw err;
  }
  const secret = decryptSecret(fresh.totpPendingSecret);
  if (!secret || !(await isValidToken(secret, token))) {
    const err = new Error("รหัสยืนยันไม่ถูกต้อง");
    err.statusCode = 400;
    throw err;
  }
  const backupCodes = generateBackupCodes();
  await prisma.admin.update({
    where: { id: admin.id },
    data: {
      twoFactorEnabled: true,
      twoFactorMethod: "totp",
      totpSecret: fresh.totpPendingSecret,
      totpPendingSecret: null,
      twoFactorBackupCodes: backupCodes.map(hashBackupCode),
    },
  });
  return { backupCodes };
}

async function isValidToken(secret, token) {
  const clean = String(token || "").replace(/\s+/g, "");
  if (!/^\d{6}$/.test(clean)) return false;
  try {
    const result = await otplib.verify({ strategy: "totp", secret, token: clean });
    return Boolean(result && result.valid);
  } catch (_e) {
    return false;
  }
}

/**
 * Verify a login-time 2FA code: a valid TOTP token OR one unused backup code.
 * Consumes the backup code when used.
 */
async function verifyLoginTotp(admin, token) {
  const fresh = await prisma.admin.findUnique({ where: { id: admin.id } });
  if (!fresh || !fresh.twoFactorEnabled || fresh.twoFactorMethod !== "totp") {
    return { ok: false, reason: "2fa_not_enabled" };
  }
  const secret = decryptSecret(fresh.totpSecret);
  if (secret && (await isValidToken(secret, token))) {
    return { ok: true, method: "totp" };
  }
  // Backup code fallback
  const clean = String(token || "").trim().toUpperCase();
  const codes = Array.isArray(fresh.twoFactorBackupCodes) ? fresh.twoFactorBackupCodes : [];
  const hashed = hashBackupCode(clean);
  const idx = codes.indexOf(hashed);
  if (idx !== -1) {
    const remaining = codes.slice();
    remaining.splice(idx, 1);
    await prisma.admin.update({
      where: { id: admin.id },
      data: { twoFactorBackupCodes: remaining },
    });
    return { ok: true, method: "backup", backupRemaining: remaining.length };
  }
  return { ok: false, reason: "invalid_code" };
}

/**
 * Turn 2FA off and wipe all secrets/backup codes.
 */
async function disableTotp(admin) {
  await prisma.admin.update({
    where: { id: admin.id },
    data: {
      twoFactorEnabled: false,
      twoFactorMethod: null,
      totpSecret: null,
      totpPendingSecret: null,
      twoFactorBackupCodes: null,
      telegramChatId: null,
    },
  });
  tgLoginCodes.delete(admin.id);
  return { disabled: true };
}

/**
 * Public status for the settings page (never leaks the secret).
 */
async function getStatus(admin) {
  const fresh = await prisma.admin.findUnique({ where: { id: admin.id } });
  if (!fresh) return { enabled: false, method: null, backupRemaining: 0, pending: false };
  const codes = Array.isArray(fresh.twoFactorBackupCodes) ? fresh.twoFactorBackupCodes : [];
  return {
    enabled: Boolean(fresh.twoFactorEnabled),
    method: fresh.twoFactorMethod || null,
    backupRemaining: codes.length,
    pending: Boolean(fresh.totpPendingSecret),
    telegramBound: Boolean(fresh.telegramChatId),
  };
}

// ===========================================================================
// TELEGRAM-BASED 2FA
// ===========================================================================

/**
 * Start binding: create a deep-link the admin opens + presses START. The webhook
 * (handleAdminBindStart) then stores their chatId. Requires the Telegram provider
 * to be active for the site (same bot as member Telegram login).
 */
async function setupTelegram(admin, siteId) {
  const active = await authProviderService.isActive(siteId, "telegram").catch(() => false);
  if (!active) {
    const err = new Error("ยังไม่ได้เปิดใช้งาน Telegram ในระบบ (ตั้งค่าที่หน้าตั้งค่าเว็บไซต์)");
    err.statusCode = 400;
    throw err;
  }
  const cfg = await authProviderService.getConfig(siteId, "telegram");
  const botUsername = cfg && cfg.publicConfig && cfg.publicConfig.botUsername;
  if (!botUsername) {
    const err = new Error("ยังไม่ได้ตั้งค่าบอท Telegram");
    err.statusCode = 400;
    throw err;
  }
  const bindToken = "adm2fa_" + crypto.randomBytes(12).toString("hex");
  tgBindSessions.set(bindToken, { adminId: admin.id, siteId, createdAt: Date.now() });
  return {
    bindToken,
    botUsername,
    botUrl: `https://t.me/${botUsername}?start=${bindToken}`,
  };
}

/**
 * Webhook hook: an admin-2FA bind token pressed START. Store the chatId on the
 * admin, send a confirmation, and enable Telegram 2FA. Returns true if handled.
 */
async function handleAdminBindStart({ startToken, chatId, siteId }) {
  if (!startToken || !String(startToken).startsWith("adm2fa_")) return false;
  const session = tgBindSessions.get(startToken);
  if (!session) return true; // it WAS an admin token, just expired/unknown — swallow
  tgBindSessions.delete(startToken);

  await prisma.admin.update({
    where: { id: session.adminId },
    data: { telegramChatId: String(chatId), twoFactorEnabled: true, twoFactorMethod: "telegram" },
  });

  try {
    const botToken = await authProviderService.getSecret(session.siteId, "telegram");
    await sendMessage({
      botToken,
      chatId,
      text: "✅ ผูก Telegram สำหรับยืนยันตัวตน 2 ชั้น (แอดมิน) สำเร็จ\nต่อไปเมื่อเข้าสู่ระบบ ระบบจะส่งรหัส 6 หลักมาที่นี่",
    });
  } catch (_e) { /* best effort */ }
  return true;
}

/**
 * Poll bind status (for the settings modal): is Telegram now bound?
 */
async function getTelegramBindStatus(admin) {
  const fresh = await prisma.admin.findUnique({ where: { id: admin.id } });
  return { bound: Boolean(fresh && fresh.telegramChatId), method: fresh && fresh.twoFactorMethod };
}

/**
 * Login step 2 (Telegram): send a fresh 6-digit code to the admin's bound chat.
 */
async function sendTelegramLoginCode(admin, siteId) {
  const fresh = await prisma.admin.findUnique({ where: { id: admin.id } });
  if (!fresh || !fresh.telegramChatId) {
    return { ok: false, reason: "not_bound" };
  }
  const code = genNumericCode();
  tgLoginCodes.set(admin.id, {
    codeHash: hashLoginCode(admin.id, code),
    expiresAt: Date.now() + TG_CODE_TTL_MS,
    attempts: 0,
  });
  try {
    const botToken = await authProviderService.getSecret(siteId, "telegram");
    const sent = await sendMessage({
      botToken,
      chatId: fresh.telegramChatId,
      text: `🔐 รหัสเข้าสู่ระบบแอดมินของคุณคือ: ${code}\nกรอกรหัสนี้ในหน้าเว็บ (หมดอายุใน 5 นาที)\n\nหากไม่ได้เป็นผู้เข้าสู่ระบบ โปรดเปลี่ยนรหัสผ่านทันที`,
    });
    if (!sent || !sent.ok) return { ok: false, reason: "send_failed" };
  } catch (_e) {
    return { ok: false, reason: "send_failed" };
  }
  return { ok: true };
}

/**
 * Verify a Telegram login code.
 */
async function verifyLoginTelegram(admin, code) {
  const fresh = await prisma.admin.findUnique({ where: { id: admin.id } });
  if (!fresh || !fresh.twoFactorEnabled || fresh.twoFactorMethod !== "telegram") {
    return { ok: false, reason: "2fa_not_enabled" };
  }
  const entry = tgLoginCodes.get(admin.id);
  if (!entry) return { ok: false, reason: "no_code" };
  if (Date.now() > entry.expiresAt) { tgLoginCodes.delete(admin.id); return { ok: false, reason: "expired" }; }
  if (entry.attempts >= TG_MAX_ATTEMPTS) { tgLoginCodes.delete(admin.id); return { ok: false, reason: "too_many" }; }

  const actual = hashLoginCode(admin.id, code);
  const match = entry.codeHash.length === actual.length &&
    crypto.timingSafeEqual(Buffer.from(entry.codeHash), Buffer.from(actual));
  if (!match) {
    entry.attempts += 1;
    return { ok: false, reason: "invalid_code" };
  }
  tgLoginCodes.delete(admin.id);
  return { ok: true, method: "telegram" };
}

/**
 * Step-up verification for a sensitive action (credit adjust, withdraw approve,
 * etc). Routes to the admin's configured 2FA method. Returns {ok} — when the
 * admin has NO 2FA enabled it returns {ok:true, skipped:true} so step-up is a
 * no-op until the admin turns 2FA on (does not lock anyone out).
 */
async function verifyStepUp(admin, code) {
  const fresh = await prisma.admin.findUnique({ where: { id: admin.id } });
  if (!fresh || !fresh.twoFactorEnabled) return { ok: true, skipped: true };
  if (!String(code || "").trim()) return { ok: false, reason: "code_required" };
  if (fresh.twoFactorMethod === "telegram") return verifyLoginTelegram(admin, code);
  return verifyLoginTotp(admin, code);
}

module.exports = {
  setupTotp,
  confirmTotp,
  verifyLoginTotp,
  disableTotp,
  getStatus,
  verifyStepUp,
  // Telegram 2FA
  setupTelegram,
  handleAdminBindStart,
  getTelegramBindStatus,
  sendTelegramLoginCode,
  verifyLoginTelegram,
};
