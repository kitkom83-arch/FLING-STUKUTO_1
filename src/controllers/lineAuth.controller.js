"use strict";

const crypto = require("crypto");
const prisma = require("../config/prisma");
const { success, fail } = require("../utils/response");
const { publicUser } = require("../services/member.service");
const { getWalletSummary, ensureWallet } = require("../services/wallet.service");
const { rotateAndSignMemberToken } = require("../services/session.service");
const authProviderService = require("../services/authProvider.service");
const identityService = require("../services/identity.service");
const authEventLog = require("../services/authEventLog.service");
const lineLoginBonus = require("../services/lineLoginBonus.service");
const lineProvider = require("../auth/providers/line/LineAuthProvider");

const PROVIDER = "line";

// Short-lived in-memory store for OAuth `state` (CSRF) + PKCE verifier + nonce.
// State is single-use and expires quickly, so an in-process map is sufficient
// (matches the low-risk, short-lived nature of an OAuth handshake). For a
// multi-instance deploy this can be swapped for a shared store later.
const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const stateStore = new Map(); // state -> { siteId, nonce, codeVerifier, expiresAt }

function putState(state, data) {
  stateStore.set(state, { ...data, expiresAt: Date.now() + STATE_TTL_MS });
}
function takeState(state) {
  const row = stateStore.get(state);
  if (!row) return null;
  stateStore.delete(state); // single use
  if (Date.now() > row.expiresAt) return null;
  return row;
}
// Opportunistic cleanup so the map does not grow unbounded.
function sweepStates() {
  const now = Date.now();
  for (const [k, v] of stateStore.entries()) {
    if (now > v.expiresAt) stateStore.delete(k);
  }
}

function clientIp(req) {
  return (req.headers["x-forwarded-for"] || "").split(",")[0].trim() || req.ip || null;
}

// PKCE helpers (S256).
function base64url(buf) {
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function makePkce() {
  const verifier = base64url(crypto.randomBytes(32));
  const challenge = base64url(crypto.createHash("sha256").update(verifier).digest());
  return { verifier, challenge };
}

// Canonical production origin + the exact member-portal callback registered in
// the LINE Developers Console. The LINE OAuth redirect_uri MUST match one of the
// console's Callback URLs byte-for-byte, so we pin a single canonical form.
const CANONICAL_SITE_ORIGIN = "https://maha1.duckdns.org";
const CANONICAL_HOST = "maha1.duckdns.org";
const CANONICAL_MEMBER_CALLBACK = "https://maha1.duckdns.org/member/";

// Normalise the stored LINE callback to the single canonical form that is
// whitelisted in the LINE console, so authorize + token-exchange always use an
// identical, valid redirect_uri regardless of what the admin DB holds:
//   - empty / unparseable            -> the canonical member callback
//   - old staging host (bn9/onrender) -> rewrite origin to maha1
//   - maha1 host at /member(/)         -> pin to ".../member/" (with slash)
// so a trailing-slash mismatch with the console can never break login.
function canonicalizeCallback(url) {
  const raw = String(url || "").trim();
  if (!raw) return CANONICAL_MEMBER_CALLBACK;
  let u;
  try {
    u = new URL(raw);
  } catch (_e) {
    return CANONICAL_MEMBER_CALLBACK; // not a parseable URL
  }
  if (/(^|\.)bn9\.one$/i.test(u.hostname) || /onrender\.com$/i.test(u.hostname)) {
    const c = new URL(CANONICAL_SITE_ORIGIN);
    u.protocol = c.protocol;
    u.host = c.host;
  }
  // Pin the member-portal callback to the exact registered form (trailing slash).
  if (u.host === CANONICAL_HOST && /^\/member\/?$/.test(u.pathname)) {
    return CANONICAL_MEMBER_CALLBACK;
  }
  return u.toString();
}

// Resolve the LINE provider's public config (channelId, callbackUrl, ...).
async function lineConfig(siteId) {
  const cfg = await authProviderService.getConfig(siteId, PROVIDER);
  const pub = cfg.publicConfig || {};
  if (pub.callbackUrl) pub.callbackUrl = canonicalizeCallback(pub.callbackUrl);
  return pub;
}

// Find an existing LINE-linked member, or create a lightweight account on first
// login (no password; a synthetic phone placeholder so NOT-NULL holds). Mirrors
// the Telegram flow so members are consistent across social providers.
async function findOrCreateLineMember(siteId, subject, profile) {
  let user = await identityService.findUserByIdentity(siteId, PROVIDER, subject);
  let created = false;
  if (!user) {
    // 1 email = 1 user: block if this LINE email already belongs to another member.
    const email = (profile && profile.email) || null;
    if (email) {
      const ownerId = await identityService.findUserIdByEmail(siteId, email);
      if (ownerId) {
        const e = new Error("อีเมลนี้ถูกใช้กับบัญชีอื่นแล้ว (1 อีเมล = 1 ผู้ใช้)");
        e.statusCode = 409;
        throw e;
      }
    }
    user = await prisma.$transaction(async (tx) => {
      return tx.user.create({
        data: {
          siteId,
          phone: `line:${subject}`,
          username: `line_${String(subject).slice(0, 24)}`,
          passwordHash: "line-oauth-no-password",
          status: "active",
          acceptTerms: true,
          lastLoginAt: new Date(),
          walletAccount: { create: { siteId, balance: "0.00", currency: "THB" } },
        },
        include: { site: true, walletAccount: true },
      });
    });
    created = true;
  }
  await identityService.linkIdentity(siteId, user.id, PROVIDER, {
    providerSubject: subject,
    providerEmail: (profile && profile.email) || null,
    displayName: (profile && profile.displayName) || null,
  });
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  await ensureWallet(user.id, prisma, siteId);
  return { user, created };
}

// 1) Start: build the LINE authorize URL for the member to be redirected to.
//    Returns { authorizeUrl, state }. The frontend redirects the browser there.
async function start(req, res) {
  const siteId = req.siteId;

  const active = await authProviderService.isActive(siteId, PROVIDER);
  if (!active) {
    return fail(res, "การเข้าสู่ระบบด้วย LINE ยังไม่เปิดใช้งาน", 400);
  }

  const pub = await lineConfig(siteId);
  if (!pub.channelId || !pub.callbackUrl) {
    return fail(res, "ผู้ให้บริการ LINE ยังตั้งค่าไม่ครบ", 400);
  }

  sweepStates();
  const state = base64url(crypto.randomBytes(24));
  const nonce = base64url(crypto.randomBytes(16));
  const usePkce = pub.usePkce !== false; // default on
  const pkce = usePkce ? makePkce() : null;
  putState(state, { siteId, nonce, codeVerifier: pkce ? pkce.verifier : null });

  const scopes = pub.requestEmail ? ["profile", "openid", "email"] : ["profile", "openid"];
  // On desktop there is no LINE app to open, so default LINE to the QR-code
  // login (scan with the phone LINE app + approve in one tap) instead of the
  // email/password form. On phones we leave it default so LINE can open the app.
  const ua = String((req.headers && req.headers["user-agent"]) || "");
  const isMobile = /android|iphone|ipad|ipod|iemobile|blackberry|line\//i.test(ua);
  const authorizeUrl = lineProvider.buildAuthorizeUrl({
    channelId: pub.channelId,
    redirectUri: pub.callbackUrl,
    state,
    nonce,
    scopes,
    codeChallenge: pkce ? pkce.challenge : undefined,
    initialAmrDisplay: isMobile ? undefined : "lineqr",
  });

  await authEventLog.record({ siteId, event: "line_login_start", status: "success", provider: PROVIDER, ip: clientIp(req) });
  return success(res, { authorizeUrl, state });
}

// 2) Callback: exchange the code for tokens, verify the id_token, then log the
//    member in (creating/linking the account). Returns our member session token.
//    The frontend calls this with the `code` + `state` it received from LINE.
async function callback(req, res) {
  const siteId = req.siteId;

  const active = await authProviderService.isActive(siteId, PROVIDER);
  if (!active) {
    return fail(res, "การเข้าสู่ระบบด้วย LINE ยังไม่เปิดใช้งาน", 400);
  }

  const body = req.body && typeof req.body === "object" ? req.body : {};
  const code = body.code;
  const state = body.state;
  if (!code || !state) {
    return fail(res, "ข้อมูลการยืนยันไม่ครบ", 400, { reason: "missing_code_or_state" });
  }

  const saved = takeState(state);
  if (!saved || saved.siteId !== siteId) {
    await authEventLog.record({ siteId, event: "line_login", status: "fail", provider: PROVIDER, detail: "bad_state", ip: clientIp(req) });
    return fail(res, "เซสชันหมดอายุ กรุณาลองใหม่", 400, { reason: "bad_state" });
  }

  const pub = await lineConfig(siteId);
  const channelSecret = await authProviderService.getSecret(siteId, PROVIDER);
  if (!pub.channelId || !channelSecret) {
    return fail(res, "ผู้ให้บริการ LINE ยังไม่ได้ตั้งค่า", 400);
  }

  let tokenResponse;
  try {
    tokenResponse = await lineProvider.exchangeCodeForToken({
      code,
      redirectUri: pub.callbackUrl,
      channelId: pub.channelId,
      channelSecret,
      codeVerifier: saved.codeVerifier || undefined,
    });
  } catch (err) {
    await authEventLog.record({ siteId, event: "line_login", status: "fail", provider: PROVIDER, detail: "token_exchange", ip: clientIp(req) });
    return fail(res, "แลกโทเคน LINE ไม่สำเร็จ", 400, { reason: err.message });
  }

  const verified = lineProvider.verifyIdToken(tokenResponse.id_token, {
    channelId: pub.channelId,
    channelSecret,
    expectedNonce: saved.nonce,
  });
  if (!verified.ok) {
    await authEventLog.record({ siteId, event: "line_login", status: "fail", provider: PROVIDER, detail: verified.reason, ip: clientIp(req) });
    return fail(res, "ยืนยัน LINE ไม่สำเร็จ", 400, { reason: verified.reason });
  }

  const { user, created } = await findOrCreateLineMember(siteId, verified.subject, verified.profile);
  const fullUser = await prisma.user.findUnique({ where: { id: user.id }, include: { site: true } });

  // First-login welcome bonus ("แคมเปญ login ผ่าน LINE +เครดิต"). Idempotent per
  // member and non-blocking: only new LINE accounts are considered, and the grant
  // itself can never fail the login. The wallet summary is fetched afterwards so
  // the response already reflects the credited bonus.
  let loginBonus = null;
  if (created) {
    loginBonus = await lineLoginBonus.grantIfEligible(fullUser.id, siteId);
  }

  await authEventLog.record({
    siteId, event: "line_login", status: "success", provider: PROVIDER,
    detail: created ? "created" : "linked", ip: clientIp(req),
  });

  return success(res, {
    token: await rotateAndSignMemberToken(fullUser),
    user: publicUser(fullUser),
    wallet: await getWalletSummary(fullUser.id, siteId),
    created,
    loginBonus: loginBonus && loginBonus.granted
      ? { granted: true, amount: loginBonus.amount }
      : { granted: false },
  });
}

module.exports = { start, callback };
