"use strict";

const crypto = require("crypto");

/**
 * secretStore.service.js
 * ----------------------
 * AES-256-GCM encryption for provider secrets (Bot Token, Client Secret, ...).
 * Ciphertext + iv + authTag are stored in the DB; the key lives only in the
 * environment (APP_SECRET_KEY) on the server — never committed, never in chat,
 * never returned to the client.
 *
 * APP_SECRET_KEY accepts:
 *   - 64 hex chars (32 bytes)
 *   - 44-char base64 (32 bytes)
 *   - any other string -> derived to 32 bytes via SHA-256 (dev convenience)
 *
 * In production APP_SECRET_KEY MUST be set to a strong 32-byte value. In local
 * dev, if it's missing we derive a key from JWT_SECRET so tests still run — but
 * that path logs a warning and must NEVER be used for real secrets.
 */

const ALGO = "aes-256-gcm";
const KEY_BYTES = 32;
const IV_BYTES = 12; // GCM standard nonce length

let warnedDevKey = false;

function resolveKey() {
  const raw = String(process.env.APP_SECRET_KEY || "").trim();
  if (raw) {
    // 64 hex chars = 32 bytes
    if (/^[0-9a-fA-F]{64}$/.test(raw)) return Buffer.from(raw, "hex");
    // base64 that decodes to exactly 32 bytes
    try {
      const b = Buffer.from(raw, "base64");
      if (b.length === KEY_BYTES) return b;
    } catch (_e) {
      /* fall through */
    }
    // Any other string: derive deterministically to 32 bytes.
    return crypto.createHash("sha256").update(raw).digest();
  }

  // No APP_SECRET_KEY: dev-only fallback derived from JWT_SECRET.
  const fallbackSource = String(process.env.JWT_SECRET || "").trim();
  if (!fallbackSource) {
    throw new Error(
      "APP_SECRET_KEY is not set and no JWT_SECRET fallback available. Refusing to encrypt secrets."
    );
  }
  if (!warnedDevKey) {
    warnedDevKey = true;
    // eslint-disable-next-line no-console
    console.warn(
      "[secretStore] APP_SECRET_KEY not set — using a DEV key derived from JWT_SECRET. Do NOT use this for real provider secrets."
    );
  }
  return crypto.createHash("sha256").update(`secretstore:${fallbackSource}`).digest();
}

/**
 * Encrypt a plaintext string. Returns { ciphertext, iv, authTag } as base64.
 */
function encrypt(plaintext) {
  const key = resolveKey();
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv(ALGO, key, iv);
  const enc = Buffer.concat([cipher.update(String(plaintext), "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    ciphertext: enc.toString("base64"),
    iv: iv.toString("base64"),
    authTag: authTag.toString("base64"),
  };
}

/**
 * Decrypt a previously-encrypted secret. Throws if the key is wrong or the
 * ciphertext was tampered with (GCM auth failure).
 */
function decrypt({ ciphertext, iv, authTag }) {
  const key = resolveKey();
  const decipher = crypto.createDecipheriv(ALGO, key, Buffer.from(iv, "base64"));
  decipher.setAuthTag(Buffer.from(authTag, "base64"));
  const dec = Buffer.concat([
    decipher.update(Buffer.from(ciphertext, "base64")),
    decipher.final(),
  ]);
  return dec.toString("utf8");
}

/**
 * Mask a secret for display: keep the last 4 chars, hide the rest.
 * e.g. "1234567890" -> "••••••7890"
 */
function maskSecret(value) {
  const s = String(value || "");
  if (!s) return "";
  if (s.length <= 4) return "••••";
  return `${"•".repeat(Math.max(s.length - 4, 4))}${s.slice(-4)}`;
}

/**
 * True when a strong APP_SECRET_KEY is configured (not the dev fallback).
 */
function hasStrongKey() {
  return Boolean(String(process.env.APP_SECRET_KEY || "").trim());
}

module.exports = { encrypt, decrypt, maskSecret, hasStrongKey };
