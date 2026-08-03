"use strict";

const crypto = require("crypto");
const prisma = require("../config/prisma");
const { hashPassword } = require("../utils/password");
const authProviderService = require("./authProvider.service");
const { sendRecoveryMessage } = require("../auth/providers/telegram/TelegramBotRecoveryProvider");

const RECOVERY_TTL_MS = Number(process.env.RECOVERY_TTL_MS || 30 * 60 * 1000); // 30 min
const RECOVERY_MIN_RESEND_MS = Number(process.env.RECOVERY_MIN_RESEND_MS || 60 * 1000); // 1 min

class RecoveryError extends Error {
  constructor(message, statusCode = 400, code = "recovery_error") {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

function hashToken(siteId, userId, token) {
  return crypto.createHash("sha256").update(`${siteId}:${userId}:${token}`).digest("hex");
}

const CANONICAL_SITE_URL = "https://maha1.duckdns.org";
function baseUrl() {
  let base = String(process.env.OROPLAY_LOBBY_URL || process.env.PUBLIC_API_BASE_URL || "").replace(/\/member\/?$/, "").replace(/\/$/, "");
  if (!base || /bn9\.one|onrender\.com/i.test(base)) base = CANONICAL_SITE_URL;
  return base;
}

/**
 * Start a Telegram password recovery: find the account (by phone or username),
 * confirm it has a linked Telegram identity, mint a single-use token, and send a
 * reset link to the member via the bot. Generic success is returned regardless
 * of whether the account exists (no user enumeration) — but we only actually
 * send when everything lines up.
 */
async function startTelegramRecovery({ siteId, identifier }) {
  const id = String(identifier || "").trim();
  if (!id) throw new RecoveryError("กรุณากรอกเบอร์หรือชื่อผู้ใช้", 400, "missing_identifier");

  // Telegram recovery requires the provider to be ACTIVE.
  const active = await authProviderService.isActive(siteId, "telegram");
  if (!active) throw new RecoveryError("การกู้รหัสผ่านผ่าน Telegram ยังไม่เปิดใช้งาน", 400, "provider_inactive");

  const user = await prisma.user.findFirst({
    where: { siteId, OR: [{ phone: id }, { username: id }] },
  });
  // Generic response to avoid revealing account existence.
  const generic = { sent: true };
  if (!user) return generic;

  const identity = await prisma.authIdentity.findFirst({
    where: { siteId, userId: user.id, provider: "telegram" },
  });
  if (!identity) return generic; // no linked Telegram -> cannot send

  // Resend cooldown.
  const latest = await prisma.passwordRecoveryRequest.findFirst({
    where: { siteId, userId: user.id, channel: "telegram" },
    orderBy: { createdAt: "desc" },
  });
  if (latest && Date.now() - new Date(latest.createdAt).getTime() < RECOVERY_MIN_RESEND_MS) {
    return generic;
  }

  const token = crypto.randomBytes(24).toString("hex");
  const expiresAt = new Date(Date.now() + RECOVERY_TTL_MS);
  await prisma.passwordRecoveryRequest.create({
    data: { siteId, userId: user.id, channel: "telegram", tokenHash: hashToken(siteId, user.id, token), expiresAt },
  });

  const link = `${baseUrl()}/member/#/reset-password?token=${token}&uid=${user.id}`;
  const botToken = await authProviderService.getSecret(siteId, "telegram");
  await sendRecoveryMessage({
    botToken,
    chatId: identity.providerSubject,
    text: `รหัสผ่านของคุณกำลังถูกกู้คืน\nกดลิงก์นี้เพื่อตั้งรหัสผ่านใหม่ (หมดอายุใน 30 นาที):\n${link}\n\nหากคุณไม่ได้ร้องขอ กรุณาเพิกเฉยข้อความนี้`,
  }).catch(() => ({ ok: false }));

  return generic;
}

/**
 * Reset the password using a recovery token. Single-use; also revokes nothing
 * else here (sessions are stateless JWT — rotating JWT secret is out of scope).
 */
async function resetPassword({ siteId, userId, token, newPassword }) {
  const pw = String(newPassword || "");
  if (pw.length < 6) throw new RecoveryError("รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร", 400, "weak_password");

  const req = await prisma.passwordRecoveryRequest.findFirst({
    where: { siteId, userId, channel: "telegram", consumedAt: null },
    orderBy: { createdAt: "desc" },
  });
  if (!req) throw new RecoveryError("ไม่พบคำขอกู้รหัสผ่าน", 400, "no_request");
  if (new Date(req.expiresAt).getTime() < Date.now()) throw new RecoveryError("ลิงก์หมดอายุ", 400, "expired");

  const expected = req.tokenHash;
  const actual = hashToken(siteId, userId, String(token || ""));
  const match =
    expected.length === actual.length &&
    crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(actual));
  if (!match) throw new RecoveryError("ลิงก์ไม่ถูกต้อง", 400, "invalid_token");

  const passwordHash = await hashPassword(pw);
  await prisma.$transaction([
    prisma.user.update({ where: { id: userId }, data: { passwordHash } }),
    prisma.passwordRecoveryRequest.update({ where: { id: req.id }, data: { consumedAt: new Date() } }),
  ]);

  return { reset: true };
}

module.exports = { startTelegramRecovery, resetPassword, RecoveryError };
