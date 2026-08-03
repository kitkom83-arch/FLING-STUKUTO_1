"use strict";

const crypto = require("crypto");

/**
 * GoogleAuthProvider
 * ------------------
 * Google Identity Services (GIS) "Sign in with Google". Flow:
 *   1) Frontend loads Google's GIS script + renders the button using the
 *      per-tenant Google OAuth Client ID (public).
 *   2) The member taps the button and approves — GIS hands the frontend a
 *      short-lived `credential` = a Google ID token (a signed JWT, RS256).
 *   3) Frontend POSTs that credential to our backend (POST /auth/google).
 *   4) We verify the ID token's signature against Google's public keys (JWKS),
 *      check the issuer / audience (our Client ID) / expiry, and read the stable
 *      Google user id (`sub`) + email + name. No client secret is needed — the
 *      ID token is self-verifying via Google's published public keys.
 *
 * The Client ID (public) is per-tenant and comes from the provider config store.
 * Docs: https://developers.google.com/identity/gsi/web/guides/verify-google-id-token
 */

const GOOGLE_ISSUERS = ["https://accounts.google.com", "accounts.google.com"];
const JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs";
const DEFAULT_ID_TOKEN_MAX_AGE_SEC = 10 * 60; // accept id_tokens issued within 10m

// --- JWKS cache (Google rotates keys; cache with a short TTL) ----------------
let _jwksCache = { keys: null, expiresAt: 0 };

function b64urlDecode(input) {
  const s = String(input || "");
  const pad = s.length % 4 === 0 ? "" : "=".repeat(4 - (s.length % 4));
  return Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/") + pad, "base64");
}

// Fetch Google's current signing keys (JWKS), cached until they expire.
async function getGoogleKeys() {
  const now = Date.now();
  if (_jwksCache.keys && now < _jwksCache.expiresAt) return _jwksCache.keys;
  const res = await fetch(JWKS_URL);
  if (!res.ok) throw new Error(`jwks endpoint ${res.status}`);
  const json = await res.json().catch(() => ({}));
  const keys = Array.isArray(json.keys) ? json.keys : [];
  // Respect Cache-Control max-age if present; default to 1 hour.
  let ttlMs = 60 * 60 * 1000;
  const cc = res.headers.get("cache-control") || "";
  const m = cc.match(/max-age=(\d+)/i);
  if (m) ttlMs = Math.max(60, Number(m[1])) * 1000;
  _jwksCache = { keys, expiresAt: now + ttlMs };
  return keys;
}

// Build a Node crypto public key from a JWK (RSA n/e).
function jwkToPem(jwk) {
  return crypto.createPublicKey({ key: jwk, format: "jwk" });
}

/**
 * Verify a Google ID token (JWT, RS256) and return the profile.
 * Checks: signature (against Google JWKS by `kid`), issuer, audience (our
 * Client ID), expiry, issued-at freshness. Optionally requires a verified email.
 *
 * @returns {Promise<{ ok: boolean, reason?: string, subject?: string, profile?: object }>}
 */
async function verifyIdToken(idToken, { clientId, maxAgeSec = DEFAULT_ID_TOKEN_MAX_AGE_SEC, requireEmailVerified = false } = {}) {
  if (!idToken || typeof idToken !== "string") return { ok: false, reason: "missing_id_token" };
  const parts = idToken.split(".");
  if (parts.length !== 3) return { ok: false, reason: "malformed_jwt" };
  const [headerB64, payloadB64, sigB64] = parts;

  let header;
  let payload;
  try {
    header = JSON.parse(b64urlDecode(headerB64).toString("utf8"));
    payload = JSON.parse(b64urlDecode(payloadB64).toString("utf8"));
  } catch (_e) {
    return { ok: false, reason: "bad_jwt_json" };
  }

  if (header.alg !== "RS256") return { ok: false, reason: "unexpected_alg" };
  if (!header.kid) return { ok: false, reason: "no_kid" };

  // Find the matching Google public key by `kid` and verify the RS256 signature.
  let keys;
  try {
    keys = await getGoogleKeys();
  } catch (_e) {
    return { ok: false, reason: "jwks_fetch_failed" };
  }
  const jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk) return { ok: false, reason: "unknown_kid" };

  let ok;
  try {
    const pubKey = jwkToPem(jwk);
    ok = crypto.verify(
      "RSA-SHA256",
      Buffer.from(`${headerB64}.${payloadB64}`),
      pubKey,
      b64urlDecode(sigB64)
    );
  } catch (_e) {
    return { ok: false, reason: "verify_error" };
  }
  if (!ok) return { ok: false, reason: "bad_signature" };

  // Standard OIDC claim checks.
  if (!GOOGLE_ISSUERS.includes(String(payload.iss))) return { ok: false, reason: "bad_issuer" };
  if (clientId && String(payload.aud) !== String(clientId)) return { ok: false, reason: "bad_audience" };
  const now = Math.floor(Date.now() / 1000);
  if (payload.exp && now > Number(payload.exp)) return { ok: false, reason: "expired" };
  if (payload.iat && now - Number(payload.iat) > maxAgeSec) return { ok: false, reason: "too_old" };
  if (!payload.sub) return { ok: false, reason: "no_subject" };
  if (requireEmailVerified && payload.email_verified === false) return { ok: false, reason: "email_not_verified" };

  return {
    ok: true,
    subject: String(payload.sub),
    profile: {
      displayName: payload.name || null,
      picture: payload.picture || null,
      email: payload.email || null,
      emailVerified: payload.email_verified === true,
    },
  };
}

module.exports = {
  JWKS_URL,
  verifyIdToken,
  getGoogleKeys,
};
