"use strict";

const crypto = require("crypto");

/**
 * TelegramAuthProvider
 * --------------------
 * Verifies a Telegram Login Widget callback. Telegram signs the auth payload
 * with a key derived from the Bot Token; we recompute the hash server-side and
 * compare (constant-time). This proves the data really came from Telegram and
 * was not tampered with.
 *
 * Reference algorithm (Telegram "Login Widget" / "Checking authorization"):
 *   secret_key = SHA256(bot_token)
 *   data_check_string = join sorted "key=value" (excluding hash) with "\n"
 *   hmac = HMAC_SHA256(data_check_string, secret_key)
 *   valid if hmac === received hash  AND  auth_date is recent
 *
 * The bot token is a SECRET — it is fetched from the encrypted secret store and
 * passed in here; it is never logged or returned.
 */

const DEFAULT_MAX_AGE_SEC = 24 * 60 * 60; // reject payloads older than 24h

// Build the data-check-string from the Telegram auth payload (all fields except
// `hash`, sorted by key, joined by newline).
function buildDataCheckString(payload) {
  return Object.keys(payload)
    .filter((k) => k !== "hash" && payload[k] !== undefined && payload[k] !== null)
    .sort()
    .map((k) => `${k}=${payload[k]}`)
    .join("\n");
}

/**
 * Verify a Telegram Login Widget payload.
 * @param {object} payload - { id, first_name, last_name?, username?, photo_url?, auth_date, hash }
 * @param {string} botToken - the bot token (secret)
 * @param {number} [maxAgeSec] - max allowed age of auth_date
 * @returns {{ ok: boolean, reason?: string, subject?: string, profile?: object }}
 */
function verifyLoginWidget(payload, botToken, maxAgeSec = DEFAULT_MAX_AGE_SEC) {
  if (!payload || typeof payload !== "object") return { ok: false, reason: "no_payload" };
  if (!payload.hash) return { ok: false, reason: "missing_hash" };
  if (!botToken) return { ok: false, reason: "missing_bot_token" };

  const secretKey = crypto.createHash("sha256").update(String(botToken)).digest();
  const dataCheckString = buildDataCheckString(payload);
  const hmac = crypto.createHmac("sha256", secretKey).update(dataCheckString).digest("hex");

  const received = String(payload.hash);
  const a = Buffer.from(hmac);
  const b = Buffer.from(received);
  const match = a.length === b.length && crypto.timingSafeEqual(a, b);
  if (!match) return { ok: false, reason: "bad_hash" };

  const authDate = Number(payload.auth_date || 0);
  const ageSec = Math.floor(Date.now() / 1000) - authDate;
  if (!authDate || ageSec > maxAgeSec || ageSec < -60) {
    return { ok: false, reason: "stale_auth_date" };
  }

  return {
    ok: true,
    subject: String(payload.id),
    profile: {
      id: String(payload.id),
      firstName: payload.first_name || "",
      lastName: payload.last_name || "",
      username: payload.username || "",
      photoUrl: payload.photo_url || "",
      displayName: [payload.first_name, payload.last_name].filter(Boolean).join(" ") || payload.username || String(payload.id),
    },
  };
}

module.exports = { verifyLoginWidget, buildDataCheckString };
