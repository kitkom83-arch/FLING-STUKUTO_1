"use strict";

const { z } = require("zod");
const prisma = require("../config/prisma");
const { success, fail } = require("../utils/response");
const { hashPassword } = require("../utils/password");
const telegramOtp = require("../services/telegramOtp.service");
const authEventLog = require("../services/authEventLog.service");

const startSchema = z.object({ identifier: z.string().min(1) });
const verifySchema = z.object({
  sessionId: z.string().min(1),
  code: z.string().min(1),
  newPassword: z.string().min(6),
});

function clientIp(req) {
  return (req.headers["x-forwarded-for"] || "").split(",")[0].trim() || req.ip || null;
}

// Start a Telegram-OTP password recovery. Finds the account by phone/username,
// confirms it has a linked Telegram identity, and returns the bot deep-link.
// Member presses START -> bot DMs OTP (only if the chat matches the linked
// account) -> member enters OTP + new password to reset.
async function startTelegram(req, res) {
  const parsed = startSchema.safeParse(req.body);
  if (!parsed.success) return fail(res, "Invalid payload", 422, { issues: parsed.error.issues });
  const identifier = parsed.data.identifier.trim();

  const user = await prisma.user.findFirst({
    where: { siteId: req.siteId, OR: [{ phone: identifier }, { username: identifier }] },
  });
  if (!user) return fail(res, "ไม่พบบัญชีนี้", 400, { code: "no_user" });
  const identity = await prisma.authIdentity.findFirst({
    where: { siteId: req.siteId, userId: user.id, provider: "telegram" },
  });
  if (!identity) {
    return fail(res, "บัญชีนี้ยังไม่ได้ผูก Telegram ไม่สามารถกู้รหัสผ่านทาง Telegram ได้", 400, { code: "no_telegram" });
  }

  try {
    const result = await telegramOtp.createStartSession({
      siteId: req.siteId, purpose: "recovery", expectUserId: user.id,
    });
    await authEventLog.record({
      siteId: req.siteId, phone: user.phone, event: "recovery_start", status: "success",
      provider: "telegram", ip: clientIp(req),
    });
    return success(res, { sessionId: result.sessionId, botUrl: result.botUrl });
  } catch (err) {
    return fail(res, err.message, err.statusCode || 400, { code: err.code });
  }
}

// Poll: has the member pressed START (code sent)?
async function status(req, res) {
  const sessionId = String(req.query.sessionId || "");
  try {
    return success(res, await telegramOtp.getStatus({ siteId: req.siteId, sessionId }));
  } catch (err) {
    return fail(res, err.message, err.statusCode || 400, { code: err.code });
  }
}

// Verify the OTP + set the new password. The verified session carries the target
// userId; the chat that received the code was already confirmed to belong to
// that user in handleStartUpdate.
async function verifyReset(req, res) {
  const parsed = verifySchema.safeParse(req.body);
  if (!parsed.success) return fail(res, "Invalid payload", 422, { issues: parsed.error.issues });
  const { sessionId, code, newPassword } = parsed.data;

  try {
    const result = await telegramOtp.verifyOtp({ siteId: req.siteId, sessionId, code });
    if (result.purpose !== "recovery" || !result.expectUserId) {
      return fail(res, "เซสชันไม่ถูกต้อง", 400, { code: "bad_session" });
    }
    const identity = await prisma.authIdentity.findFirst({
      where: { siteId: req.siteId, userId: result.expectUserId, provider: "telegram" },
    });
    if (!identity || String(identity.providerSubject) !== String(result.chatId)) {
      return fail(res, "บัญชี Telegram ไม่ตรงกัน", 400, { code: "chat_mismatch" });
    }

    const passwordHash = await hashPassword(newPassword);
    await prisma.user.update({ where: { id: result.expectUserId }, data: { passwordHash } });

    await authEventLog.record({
      siteId: req.siteId, event: "recovery_reset", status: "success", provider: "telegram", ip: clientIp(req),
    });
    return success(res, { reset: true });
  } catch (err) {
    await authEventLog.record({
      siteId: req.siteId, event: "recovery_reset", status: "fail", provider: "telegram",
      detail: err.code, ip: clientIp(req),
    });
    return fail(res, err.message, err.statusCode || 400, { code: err.code });
  }
}

module.exports = { startTelegram, status, verifyReset };
