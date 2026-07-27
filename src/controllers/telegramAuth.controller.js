"use strict";

const prisma = require("../config/prisma");
const { success, fail } = require("../utils/response");
const { publicUser } = require("../services/member.service");
const { getWalletSummary, ensureWallet } = require("../services/wallet.service");
const { rotateAndSignMemberToken } = require("../services/session.service");
const authProviderService = require("../services/authProvider.service");
const identityService = require("../services/identity.service");
const authEventLog = require("../services/authEventLog.service");
const { verifyLoginWidget } = require("../auth/providers/telegram/TelegramAuthProvider");
const telegramOtp = require("../services/telegramOtp.service");

const PROVIDER = "telegram";

function clientIp(req) {
  return (req.headers["x-forwarded-for"] || "").split(",")[0].trim() || req.ip || null;
}

// Find or create a member for a Telegram identity subject (the chat/user id).
// Returns { user, created }.
async function findOrCreateTelegramMember(siteId, subject, displayName) {
  let user = await identityService.findUserByIdentity(siteId, PROVIDER, subject);
  let created = false;
  if (!user) {
    user = await prisma.$transaction(async (tx) => {
      return tx.user.create({
        data: {
          siteId,
          phone: `tg:${subject}`,
          username: `tg_${subject}`,
          passwordHash: "telegram-oauth-no-password",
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
    displayName: displayName || null,
  });
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  await ensureWallet(user.id, prisma, siteId);
  return { user, created };
}

// Telegram Login Widget callback. The widget posts the signed auth payload
// (id, first_name, ..., auth_date, hash). We verify the hash with the tenant's
// Bot Token (from the encrypted secret store), then log the member in — creating
// a lightweight account on first login and linking the Telegram identity.
async function verify(req, res) {
  const siteId = req.siteId;

  // Provider must be enabled + ACTIVE for this tenant.
  const active = await authProviderService.isActive(siteId, PROVIDER);
  if (!active) {
    return fail(res, "การเข้าสู่ระบบด้วย Telegram ยังไม่เปิดใช้งาน", 400);
  }

  const payload = req.body && typeof req.body === "object" ? req.body : {};
  const botToken = await authProviderService.getSecret(siteId, PROVIDER);
  if (!botToken) {
    return fail(res, "ผู้ให้บริการยังไม่ได้ตั้งค่า", 400);
  }

  const result = verifyLoginWidget(payload, botToken);
  if (!result.ok) {
    await authEventLog.record({
      siteId, event: "login_telegram", status: "fail", provider: "telegram",
      detail: result.reason, ip: clientIp(req),
    });
    return fail(res, "ยืนยัน Telegram ไม่สำเร็จ", 400, { reason: result.reason });
  }

  const subject = result.subject;
  const profile = result.profile;

  // Find an existing linked member, or create one on first Telegram login.
  let user = await identityService.findUserByIdentity(siteId, PROVIDER, subject);
  let created = false;
  if (!user) {
    user = await prisma.$transaction(async (tx) => {
      // Telegram accounts have no phone by default; use a stable synthetic phone
      // placeholder so existing NOT-NULL constraints hold. The member can add a
      // real phone later in profile.
      const syntheticPhone = `tg:${subject}`;
      const createdUser = await tx.user.create({
        data: {
          siteId,
          phone: syntheticPhone,
          username: profile.username || `tg_${subject}`,
          // No password login for Telegram-only accounts; store an unusable hash.
          passwordHash: "telegram-oauth-no-password",
          status: "active",
          acceptTerms: true,
          lastLoginAt: new Date(),
          walletAccount: { create: { siteId, balance: "0.00", currency: "THB" } },
        },
        include: { site: true, walletAccount: true },
      });
      return createdUser;
    });
    created = true;
  }

  await identityService.linkIdentity(siteId, user.id, PROVIDER, {
    providerSubject: subject,
    displayName: profile.displayName,
  });

  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  await ensureWallet(user.id, prisma, siteId);

  // Reload with site for the token.
  const fullUser = await prisma.user.findUnique({ where: { id: user.id }, include: { site: true } });

  await authEventLog.record({
    siteId, event: "login_telegram", status: "success", provider: "telegram",
    detail: created ? "created" : "linked", ip: clientIp(req),
  });

  return success(res, {
    token: await rotateAndSignMemberToken(fullUser),
    user: publicUser(fullUser),
    wallet: await getWalletSummary(fullUser.id, siteId),
    created,
  });
}

// --- Deep-link OTP flow ----------------------------------------------------

// Start: create a session + return the bot deep-link the member should open.
async function otpStart(req, res) {
  const siteId = req.siteId;
  const purpose = String(req.body && req.body.purpose) === "signup" ? "signup" : "login";
  try {
    const result = await telegramOtp.createStartSession({ siteId, purpose });
    await authEventLog.record({ siteId, event: "telegram_otp_start", status: "success", provider: "telegram", ip: clientIp(req) });
    return success(res, result); // { sessionId, botUrl }
  } catch (err) {
    return fail(res, err.message, err.statusCode || 400, { code: err.code });
  }
}

// Status: has the member pressed START (chat linked + code sent)?
async function otpStatus(req, res) {
  const sessionId = String(req.query.sessionId || req.body && req.body.sessionId || "");
  try {
    return success(res, await telegramOtp.getStatus({ siteId: req.siteId, sessionId }));
  } catch (err) {
    return fail(res, err.message, err.statusCode || 400, { code: err.code });
  }
}

// Verify: member typed the OTP -> login / create the member.
async function otpVerify(req, res) {
  const siteId = req.siteId;
  const sessionId = String(req.body && req.body.sessionId || "");
  const code = String(req.body && req.body.code || "");
  try {
    const linked = await telegramOtp.verifyOtp({ siteId, sessionId, code });
    const { user, created } = await findOrCreateTelegramMember(siteId, linked.chatId, linked.displayName);
    const fullUser = await prisma.user.findUnique({ where: { id: user.id }, include: { site: true, bankAccounts: true } });
    await authEventLog.record({
      siteId, event: "login_telegram_otp", status: "success", provider: "telegram",
      detail: created ? "created" : "linked", ip: clientIp(req),
    });
    return success(res, {
      token: await rotateAndSignMemberToken(fullUser),
      user: publicUser(fullUser),
      wallet: await getWalletSummary(fullUser.id, siteId),
      created,
    });
  } catch (err) {
    await authEventLog.record({
      siteId, event: "login_telegram_otp", status: "fail", provider: "telegram",
      detail: err.code, ip: clientIp(req),
    });
    return fail(res, err.message, err.statusCode || 400, { code: err.code });
  }
}

// Webhook: Telegram POSTs updates here. We only act on /start <token> messages.
// Protected by a secret token compared against the X-Telegram-Bot-Api-Secret-Token
// header (set when registering the webhook).
async function webhook(req, res) {
  const expected = String(process.env.TELEGRAM_WEBHOOK_SECRET || "").trim();
  const got = String(req.headers["x-telegram-bot-api-secret-token"] || "").trim();
  if (expected && got !== expected) {
    return res.status(401).json({ ok: false });
  }
  // Always 200 quickly so Telegram doesn't retry; process best-effort.
  res.status(200).json({ ok: true });

  try {
    const update = req.body || {};
    const msg = update.message || update.edited_message;
    if (!msg || !msg.text || !msg.chat) return;
    const text = String(msg.text).trim();
    if (!text.startsWith("/start")) return;
    const parts = text.split(/\s+/);
    const startToken = parts[1];
    if (!startToken) return;
    const from = msg.from || {};
    const displayName = [from.first_name, from.last_name].filter(Boolean).join(" ") || from.username || String(msg.chat.id);
    // Admin 2FA bind tokens (adm2fa_...) are handled separately: they link the
    // admin's chatId for Telegram-based 2FA instead of the member login flow.
    if (String(startToken).startsWith("adm2fa_")) {
      const adminTwoFactorService = require("../services/adminTwoFactor.service");
      await adminTwoFactorService.handleAdminBindStart({ startToken, chatId: msg.chat.id });
      return;
    }
    await telegramOtp.handleStartUpdate({
      startToken,
      chatId: msg.chat.id,
      username: from.username || null,
      displayName,
    });
  } catch (_e) {
    /* webhook must never throw back to Telegram */
  }
}

module.exports = { verify, otpStart, otpStatus, otpVerify, webhook };
