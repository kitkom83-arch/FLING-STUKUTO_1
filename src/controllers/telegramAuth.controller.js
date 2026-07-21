"use strict";

const prisma = require("../config/prisma");
const { success, fail } = require("../utils/response");
const { publicUser } = require("../services/member.service");
const { getWalletSummary, ensureWallet } = require("../services/wallet.service");
const { signMemberToken } = require("../services/session.service");
const authProviderService = require("../services/authProvider.service");
const identityService = require("../services/identity.service");
const authEventLog = require("../services/authEventLog.service");
const { verifyLoginWidget } = require("../auth/providers/telegram/TelegramAuthProvider");

const PROVIDER = "telegram";

function clientIp(req) {
  return (req.headers["x-forwarded-for"] || "").split(",")[0].trim() || req.ip || null;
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
    token: signMemberToken(fullUser),
    user: publicUser(fullUser),
    wallet: await getWalletSummary(fullUser.id, siteId),
    created,
  });
}

module.exports = { verify };
