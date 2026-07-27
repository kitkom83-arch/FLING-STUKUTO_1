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

const ISSUER = "FLING STUKUTO Admin";
const BACKUP_CODE_COUNT = 8;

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
    },
  });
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
  };
}

module.exports = {
  setupTotp,
  confirmTotp,
  verifyLoginTotp,
  disableTotp,
  getStatus,
};
