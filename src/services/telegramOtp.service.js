"use strict";

const crypto = require("crypto");
const prisma = require("../config/prisma");
const authProviderService = require("./authProvider.service");
const { sendMessage } = require("../auth/providers/telegram/TelegramBotRecoveryProvider");

// Deep-link Telegram OTP. The member opens t.me/<bot>?start=<startToken> and
// presses START; the webhook then links the chat and an OTP is sent. The member
// enters the OTP to finish login/signup.

const SESSION_TTL_MS = Number(process.env.TELEGRAM_OTP_TTL_MS || 15 * 60 * 1000); // 15 min
const CODE_LENGTH = 6;
const MAX_ATTEMPTS = 5;

class TelegramOtpError extends Error {
  constructor(message, statusCode = 400, code = "telegram_otp_error") {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

function genStartToken() {
  return crypto.randomBytes(16).toString("hex");
}
function genCode() {
  return String(crypto.randomInt(0, 10 ** CODE_LENGTH)).padStart(CODE_LENGTH, "0");
}
function hashCode(sessionId, code) {
  return crypto.createHash("sha256").update(`${sessionId}:${code}`).digest("hex");
}

async function botUsername(siteId) {
  const cfg = await authProviderService.getConfig(siteId, "telegram");
  return (cfg.publicConfig && cfg.publicConfig.botUsername) || null;
}

// Canonical production site URL. Auto-login / recovery links MUST point here.
const CANONICAL_SITE_URL = "https://maha1.duckdns.org";

// Public site base URL for building a tap-to-return login link. We force the
// canonical production domain and ignore any stale staging host (bn9.one /
// onrender.com) that may still be baked into the VPS env, so the Telegram
// "auto-login" button always opens the correct site.
function siteBaseUrl() {
  let base = String(process.env.OROPLAY_LOBBY_URL || process.env.PUBLIC_API_BASE_URL || "")
    .replace(/\/member\/?$/, "")
    .replace(/\/$/, "");
  if (!base || /bn9\.one|onrender\.com/i.test(base)) base = CANONICAL_SITE_URL;
  return base;
}

// 1) Create a start session and return the deep-link URL for the member to open.
// For recovery, pass expectUserId so verify can confirm the Telegram chat that
// pressed START actually belongs to that user (the one resetting their password).
async function createStartSession({ siteId, purpose = "login", expectUserId = null }) {
  const active = await authProviderService.isActive(siteId, "telegram");
  if (!active) throw new TelegramOtpError("Telegram ยังไม่เปิดใช้งาน", 400, "provider_inactive");
  const uname = await botUsername(siteId);
  if (!uname) throw new TelegramOtpError("ยังไม่ได้ตั้งค่าบอท", 400, "no_bot");

  const validPurpose = ["signup", "login", "recovery"].includes(purpose) ? purpose : "login";
  const startToken = genStartToken();
  const session = await prisma.telegramLinkSession.create({
    data: {
      siteId,
      purpose: validPurpose,
      startToken,
      // Reuse displayName column to carry the target userId for recovery.
      displayName: validPurpose === "recovery" && expectUserId ? `uid:${expectUserId}` : null,
      expiresAt: new Date(Date.now() + SESSION_TTL_MS),
    },
  });
  return {
    sessionId: session.id,
    startToken,
    botUrl: `https://t.me/${uname}?start=${startToken}`,
  };
}

// 2) Called from the webhook when a /start <token> update arrives. Links the
// chat to the session and sends the OTP code.
async function handleStartUpdate({ startToken, chatId, username, displayName }) {
  if (!startToken || !chatId) return { ok: false, reason: "missing" };
  const session = await prisma.telegramLinkSession.findUnique({ where: { startToken } });
  if (!session) return { ok: false, reason: "no_session" };
  if (session.consumedAt) return { ok: false, reason: "consumed" };
  if (new Date(session.expiresAt).getTime() < Date.now()) return { ok: false, reason: "expired" };

  // For a RECOVERY session, the chat that pressed START must be the SAME
  // Telegram account linked to the user resetting their password. Otherwise a
  // stranger could press START and hijack the reset. The target userId is in
  // displayName as "uid:<id>" — keep it intact.
  const isRecovery = session.purpose === "recovery";
  const expectUserId = String(session.displayName || "").startsWith("uid:")
    ? String(session.displayName).slice(4)
    : null;
  if (isRecovery && expectUserId) {
    const identity = await prisma.authIdentity.findFirst({
      where: { siteId: session.siteId, userId: expectUserId, provider: "telegram" },
    });
    if (!identity || String(identity.providerSubject) !== String(chatId)) {
      // Wrong Telegram account — do NOT send a code. Silently ignore.
      return { ok: false, reason: "chat_mismatch" };
    }
  }

  const code = genCode();
  await prisma.telegramLinkSession.update({
    where: { id: session.id },
    data: {
      chatId: String(chatId),
      username: username || null,
      // Preserve the recovery uid marker; only set a display name for non-recovery.
      displayName: isRecovery ? session.displayName : (displayName || null),
      codeHash: hashCode(session.id, code),
      linkedAt: new Date(),
    },
  });

  const botToken = await authProviderService.getSecret(session.siteId, "telegram");
  const purposeText = isRecovery ? "รีเซ็ตรหัสผ่าน" : "เข้าสู่ระบบ";

  // For a LOGIN/SIGNUP flow, offer a one-tap return link that carries the
  // sessionId + code so the site can auto-verify (no manual typing). This is
  // still safe against login-CSRF: the link is DM'd ONLY to the Telegram user
  // who pressed START, and it contains the code the attacker (who created the
  // session) never sees. Recovery keeps the code-only flow (needs a new
  // password entered on the reset page anyway).
  const base = siteBaseUrl();
  let text;
  let replyMarkup;
  if (!isRecovery && base) {
    const link = `${base}/member/#/tg-login?sid=${session.id}&code=${code}`;
    // Present the one-tap link as an inline button instead of a raw URL: a bare
    // link in chat scares users off, while a labelled button reads as trusted.
    text = `🔐 รหัสยืนยัน (${purposeText}) ของคุณคือ: ${code}\n\n`
      + `▶️ กดปุ่มด้านล่างเพื่อเข้าสู่ระบบอัตโนมัติ (ไม่ต้องพิมพ์รหัส)\n`
      + `หรือกรอกรหัสด้านบนในหน้าเว็บเองก็ได้ (หมดอายุใน 10 นาที)`;
    replyMarkup = { inline_keyboard: [[{ text: "✅ เข้าสู่ระบบอัตโนมัติ", url: link }]] };
  } else {
    text = `🔐 รหัสยืนยัน (${purposeText}) ของคุณคือ: ${code}\nกรอกรหัสนี้ในหน้าเว็บ (หมดอายุใน 10 นาที)`;
  }

  await sendMessage({ botToken, chatId, text, replyMarkup }).catch(() => ({ ok: false }));

  return { ok: true };
}

// 3) Poll status: has the member pressed START (chat linked / code sent)?
async function getStatus({ siteId, sessionId }) {
  const s = await prisma.telegramLinkSession.findFirst({ where: { id: sessionId, siteId } });
  if (!s) throw new TelegramOtpError("ไม่พบเซสชัน", 404, "no_session");
  return {
    linked: Boolean(s.chatId),
    codeSent: Boolean(s.codeHash),
    expired: new Date(s.expiresAt).getTime() < Date.now(),
    consumed: Boolean(s.consumedAt),
  };
}

// 4) Verify the OTP the member typed. Returns { chatId, username, displayName,
// purpose } on success; caller creates/links the member.
async function verifyOtp({ siteId, sessionId, code }) {
  const s = await prisma.telegramLinkSession.findFirst({ where: { id: sessionId, siteId } });
  if (!s) throw new TelegramOtpError("ไม่พบเซสชัน กรุณาเริ่มใหม่", 400, "no_session");
  if (s.consumedAt) throw new TelegramOtpError("เซสชันถูกใช้แล้ว", 400, "consumed");
  if (!s.chatId || !s.codeHash) throw new TelegramOtpError("กรุณากด START ในเทเลแกรมก่อน", 400, "not_linked");
  if (new Date(s.expiresAt).getTime() < Date.now()) throw new TelegramOtpError("รหัสหมดอายุ กรุณาเริ่มใหม่", 400, "expired");
  if (s.attempts >= MAX_ATTEMPTS) throw new TelegramOtpError("กรอกรหัสผิดหลายครั้ง กรุณาเริ่มใหม่", 429, "too_many");

  const actual = hashCode(s.id, String(code || "").trim());
  const match =
    s.codeHash.length === actual.length &&
    crypto.timingSafeEqual(Buffer.from(s.codeHash), Buffer.from(actual));
  if (!match) {
    await prisma.telegramLinkSession.update({ where: { id: s.id }, data: { attempts: { increment: 1 } } });
    throw new TelegramOtpError("รหัสไม่ถูกต้อง", 400, "invalid_code");
  }

  await prisma.telegramLinkSession.update({ where: { id: s.id }, data: { consumedAt: new Date() } });
  const expectUserId = String(s.displayName || "").startsWith("uid:") ? String(s.displayName).slice(4) : null;
  return { chatId: s.chatId, username: s.username, purpose: s.purpose, expectUserId };
}

module.exports = {
  createStartSession,
  handleStartUpdate,
  getStatus,
  verifyOtp,
  TelegramOtpError,
};
