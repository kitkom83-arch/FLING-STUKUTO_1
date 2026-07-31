"use strict";

const prisma = require("../config/prisma");
const { success, fail } = require("../utils/response");
const { publicUser } = require("../services/member.service");
const { getWalletSummary, ensureWallet } = require("../services/wallet.service");
const { rotateAndSignMemberToken } = require("../services/session.service");
const authProviderService = require("../services/authProvider.service");
const identityService = require("../services/identity.service");
const authEventLog = require("../services/authEventLog.service");
const googleProvider = require("../auth/providers/google/GoogleAuthProvider");

const PROVIDER = "google";

function clientIp(req) {
  return (req.headers["x-forwarded-for"] || "").split(",")[0].trim() || req.ip || null;
}

// Resolve the Google provider's public config (clientId, ...).
async function googleConfig(siteId) {
  const cfg = await authProviderService.getConfig(siteId, PROVIDER);
  return cfg.publicConfig || {};
}

// Find an existing Google-linked member, or create a lightweight account on
// first login (no password; a synthetic phone placeholder so NOT-NULL holds).
// Mirrors the LINE/Telegram flow so members stay consistent across providers.
async function findOrCreateGoogleMember(siteId, subject, profile) {
  let user = await identityService.findUserByIdentity(siteId, PROVIDER, subject);
  let created = false;
  if (!user) {
    // 1 email = 1 user: if this Google email already belongs to a different
    // member, block the new sign-up (กันใช้เมลเดียวผูกหลาย USER).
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
          phone: `google:${subject}`,
          username: `google_${String(subject).slice(0, 24)}`,
          passwordHash: "google-oauth-no-password",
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

// POST /auth/google — verify a Google ID token (the GIS `credential`) and log
// the member in, creating/linking the account. Same endpoint handles both
// "Sign up with Google" and "Sign in with Google" (first credential creates the
// account, later ones just log in). Returns our member session token.
async function verify(req, res) {
  const siteId = req.siteId;

  const active = await authProviderService.isActive(siteId, PROVIDER);
  if (!active) {
    return fail(res, "การเข้าสู่ระบบด้วย Google ยังไม่เปิดใช้งาน", 400);
  }

  const body = req.body && typeof req.body === "object" ? req.body : {};
  // GIS returns the ID token in `credential`; accept a few common aliases too.
  const idToken = body.credential || body.idToken || body.id_token || body.token;
  if (!idToken) {
    return fail(res, "ข้อมูลการยืนยันไม่ครบ", 400, { reason: "missing_credential" });
  }

  const pub = await googleConfig(siteId);
  if (!pub.clientId) {
    return fail(res, "ผู้ให้บริการ Google ยังตั้งค่าไม่ครบ", 400, { reason: "no_client_id" });
  }

  let verified;
  try {
    verified = await googleProvider.verifyIdToken(idToken, { clientId: pub.clientId });
  } catch (err) {
    await authEventLog.record({ siteId, event: "google_login", status: "fail", provider: PROVIDER, detail: "verify_error", ip: clientIp(req) });
    return fail(res, "ยืนยัน Google ไม่สำเร็จ", 400, { reason: (err && err.message) || "verify_error" });
  }
  if (!verified.ok) {
    await authEventLog.record({ siteId, event: "google_login", status: "fail", provider: PROVIDER, detail: verified.reason, ip: clientIp(req) });
    return fail(res, "ยืนยัน Google ไม่สำเร็จ", 400, { reason: verified.reason });
  }

  const { user, created } = await findOrCreateGoogleMember(siteId, verified.subject, verified.profile);
  const fullUser = await prisma.user.findUnique({ where: { id: user.id }, include: { site: true } });

  await authEventLog.record({
    siteId, event: "google_login", status: "success", provider: PROVIDER,
    detail: created ? "created" : "linked", ip: clientIp(req),
  });

  return success(res, {
    token: await rotateAndSignMemberToken(fullUser),
    user: publicUser(fullUser),
    wallet: await getWalletSummary(fullUser.id, siteId),
    created,
  });
}

module.exports = { verify };
