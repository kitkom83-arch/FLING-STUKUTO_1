"use strict";

const crypto = require("crypto");

/**
 * LineAuthProvider
 * ----------------
 * LINE Login v2.1 (OAuth 2.0 / OpenID Connect). Flow:
 *   1) Redirect the member to LINE's authorize endpoint with our channelId,
 *      redirect_uri, a random `state` (CSRF) and (optionally) a PKCE challenge.
 *   2) LINE redirects back to our callback with `code` + `state`.
 *   3) We exchange the `code` for an access token + id_token at the token
 *      endpoint (server-side, using the Channel Secret).
 *   4) We verify the id_token (a JWT signed HS256 with the Channel Secret) and
 *      read the stable LINE user id (`sub`) + display name / picture / email.
 *
 * The Channel ID (public) and Channel Secret (secret) are per-tenant and come
 * from the encrypted provider config store — never hard-coded. This keeps the
 * system multi-tenant so each site owner sets their own LINE Login channel.
 *
 * Docs: https://developers.line.biz/en/docs/line-login/integrate-line-login/
 */

const AUTHORIZE_URL = "https://access.line.me/oauth2/v2.1/authorize";
const TOKEN_URL = "https://api.line.me/oauth2/v2.1/token";
const DEFAULT_ID_TOKEN_MAX_AGE_SEC = 5 * 60; // reject id_tokens issued > 5m ago

// Build the LINE authorize URL the member's browser is redirected to.
// `scopes` defaults to profile + openid (email requires channel approval).
function buildAuthorizeUrl({ channelId, redirectUri, state, nonce, scopes = ["profile", "openid"], codeChallenge, initialAmrDisplay }) {
  if (!channelId) throw new Error("channelId is required");
  if (!redirectUri) throw new Error("redirectUri is required");
  if (!state) throw new Error("state is required");
  const params = new URLSearchParams({
    response_type: "code",
    client_id: String(channelId),
    redirect_uri: redirectUri,
    state,
    scope: scopes.join(" "),
  });
  if (nonce) params.set("nonce", nonce);
  if (codeChallenge) {
    params.set("code_challenge", codeChallenge);
    params.set("code_challenge_method", "S256");
  }
  // initial_amr_display=lineqr makes LINE show the QR-code login first (best for
  // desktop: the member scans with the LINE app on their phone and approves in
  // one tap instead of typing an email + password).
  if (initialAmrDisplay) params.set("initial_amr_display", String(initialAmrDisplay));
  return `${AUTHORIZE_URL}?${params.toString()}`;
}

// Exchange an authorization `code` for tokens. Requires the Channel Secret.
// Returns the raw token response { access_token, id_token, ... } on success.
async function exchangeCodeForToken({ code, redirectUri, channelId, channelSecret, codeVerifier }) {
  if (!code) throw new Error("code is required");
  if (!channelId || !channelSecret) throw new Error("channel credentials required");
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri,
    client_id: String(channelId),
    client_secret: String(channelSecret),
  });
  if (codeVerifier) body.set("code_verifier", codeVerifier);

  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const reason = json.error_description || json.error || `token endpoint ${res.status}`;
    const err = new Error(reason);
    err.statusCode = 400;
    throw err;
  }
  return json;
}

// Base64URL decode -> Buffer.
function b64urlDecode(input) {
  const pad = input.length % 4 === 0 ? "" : "=".repeat(4 - (input.length % 4));
  return Buffer.from(input.replace(/-/g, "+").replace(/_/g, "/") + pad, "base64");
}

/**
 * Verify a LINE id_token (JWT, HS256, signed with the Channel Secret) and return
 * the profile. We check the signature, issuer, audience (channelId), expiry and
 * (if provided) the nonce. This proves the identity came from LINE untampered.
 *
 * @returns {{ ok: boolean, reason?: string, subject?: string, profile?: object }}
 */
function verifyIdToken(idToken, { channelId, channelSecret, expectedNonce, maxAgeSec = DEFAULT_ID_TOKEN_MAX_AGE_SEC } = {}) {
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

  if (header.alg !== "HS256") return { ok: false, reason: "unexpected_alg" };

  // Recompute the HMAC signature and compare in constant time.
  const expectedSig = crypto
    .createHmac("sha256", String(channelSecret))
    .update(`${headerB64}.${payloadB64}`)
    .digest();
  const gotSig = b64urlDecode(sigB64);
  if (expectedSig.length !== gotSig.length || !crypto.timingSafeEqual(expectedSig, gotSig)) {
    return { ok: false, reason: "bad_signature" };
  }

  // Standard OIDC claim checks.
  if (payload.iss !== "https://access.line.me") return { ok: false, reason: "bad_issuer" };
  if (String(payload.aud) !== String(channelId)) return { ok: false, reason: "bad_audience" };
  const now = Math.floor(Date.now() / 1000);
  if (payload.exp && now > Number(payload.exp)) return { ok: false, reason: "expired" };
  if (payload.iat && now - Number(payload.iat) > maxAgeSec) return { ok: false, reason: "too_old" };
  if (expectedNonce && payload.nonce !== expectedNonce) return { ok: false, reason: "bad_nonce" };
  if (!payload.sub) return { ok: false, reason: "no_subject" };

  return {
    ok: true,
    subject: String(payload.sub),
    profile: {
      displayName: payload.name || null,
      picture: payload.picture || null,
      email: payload.email || null,
    },
  };
}

module.exports = {
  AUTHORIZE_URL,
  TOKEN_URL,
  buildAuthorizeUrl,
  exchangeCodeForToken,
  verifyIdToken,
};
