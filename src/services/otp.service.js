"use strict";

const crypto = require("crypto");
const prisma = require("../config/prisma");
const { getPolicy } = require("./authPolicy.service");
const { LocalMockOtpProvider, TEST_FIXED_CODE } = require("../auth/providers/otp/LocalMockOtpProvider");

// --- Tunables -------------------------------------------------------------
const OTP_TTL_MS = Number(process.env.OTP_TTL_MS || 5 * 60 * 1000); // 5 min
const OTP_MIN_RESEND_MS = Number(process.env.OTP_MIN_RESEND_MS || 30 * 1000); // 30s
const OTP_MAX_PER_HOUR = Number(process.env.OTP_MAX_PER_HOUR || 5);
const OTP_MAX_ATTEMPTS = Number(process.env.OTP_MAX_ATTEMPTS || 5);
const CODE_LENGTH = 6;

const PURPOSES = ["signup", "login"];

// Provider registry. Only local_mock in P0.
const PROVIDERS = {
  local_mock: new LocalMockOtpProvider(),
};

function providerFor(name) {
  return PROVIDERS[name] || PROVIDERS.local_mock;
}

function hashCode(siteId, phone, purpose, code) {
  // Bind the hash to site+phone+purpose so a code can't be replayed elsewhere.
  return crypto
    .createHash("sha256")
    .update(`${siteId}:${phone}:${purpose}:${code}`)
    .digest("hex");
}

function generateCode(environment) {
  // In test env use a fixed, well-known code so testers can proceed without
  // reading server logs. In live env generate a random 6-digit code.
  if (environment === "test") return TEST_FIXED_CODE;
  const n = crypto.randomInt(0, 10 ** CODE_LENGTH);
  return String(n).padStart(CODE_LENGTH, "0");
}

class OtpError extends Error {
  constructor(message, statusCode = 400, code = "otp_error") {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

function normalizePurpose(purpose) {
  const p = String(purpose || "").toLowerCase();
  if (!PURPOSES.includes(p)) throw new OtpError("Invalid OTP purpose", 400, "invalid_purpose");
  return p;
}

/**
 * Start an OTP challenge: generate + store (hashed) a code and dispatch it via
 * the tenant's provider. Enforces resend cooldown and hourly cap.
 * Returns { expiresAt, resendAfterMs }.
 */
async function startOtp({ siteId, phone, purpose }) {
  purpose = normalizePurpose(purpose);
  const cleanPhone = String(phone || "").trim();
  if (cleanPhone.length < 6) throw new OtpError("Invalid phone number", 400, "invalid_phone");

  const policy = await getPolicy(siteId);
  const environment = policy.otpEnvironment;
  const providerName = policy.otpProvider;

  const now = Date.now();

  // Rate limit: hourly cap for this site+phone+purpose.
  const oneHourAgo = new Date(now - 60 * 60 * 1000);
  const recentCount = await prisma.otpChallenge.count({
    where: { siteId, phone: cleanPhone, purpose, createdAt: { gte: oneHourAgo } },
  });
  if (recentCount >= OTP_MAX_PER_HOUR) {
    throw new OtpError("ขอรหัส OTP บ่อยเกินไป กรุณาลองใหม่ภายหลัง", 429, "rate_limited");
  }

  // Resend cooldown: block if a very recent challenge exists.
  const latest = await prisma.otpChallenge.findFirst({
    where: { siteId, phone: cleanPhone, purpose },
    orderBy: { createdAt: "desc" },
  });
  if (latest) {
    const sinceMs = now - new Date(latest.createdAt).getTime();
    if (sinceMs < OTP_MIN_RESEND_MS) {
      const err = new OtpError("กรุณารอสักครู่ก่อนขอรหัสใหม่", 429, "resend_cooldown");
      err.resendAfterMs = OTP_MIN_RESEND_MS - sinceMs;
      throw err;
    }
  }

  const code = generateCode(environment);
  const expiresAt = new Date(now + OTP_TTL_MS);

  await prisma.otpChallenge.create({
    data: {
      siteId,
      phone: cleanPhone,
      purpose,
      codeHash: hashCode(siteId, cleanPhone, purpose, code),
      expiresAt,
      maxAttempts: OTP_MAX_ATTEMPTS,
    },
  });

  await providerFor(providerName).sendCode({ siteId, phone: cleanPhone, purpose, code, environment });

  return { expiresAt, resendAfterMs: OTP_MIN_RESEND_MS };
}

/**
 * Verify an OTP code for a site+phone+purpose. On success the challenge is
 * consumed (single-use). Throws OtpError on invalid / expired / exhausted.
 * Returns true on success.
 */
async function verifyOtp({ siteId, phone, purpose, code }) {
  purpose = normalizePurpose(purpose);
  const cleanPhone = String(phone || "").trim();
  const cleanCode = String(code || "").trim();
  if (!cleanCode) throw new OtpError("กรุณากรอกรหัส OTP", 400, "missing_code");

  const challenge = await prisma.otpChallenge.findFirst({
    where: { siteId, phone: cleanPhone, purpose, consumedAt: null },
    orderBy: { createdAt: "desc" },
  });
  if (!challenge) throw new OtpError("ไม่พบคำขอ OTP กรุณาขอรหัสใหม่", 400, "no_challenge");

  if (new Date(challenge.expiresAt).getTime() < Date.now()) {
    throw new OtpError("รหัส OTP หมดอายุ กรุณาขอรหัสใหม่", 400, "expired");
  }
  if (challenge.attempts >= challenge.maxAttempts) {
    throw new OtpError("กรอกรหัสผิดเกินจำนวนครั้ง กรุณาขอรหัสใหม่", 429, "too_many_attempts");
  }

  const expected = challenge.codeHash;
  const actual = hashCode(siteId, cleanPhone, purpose, cleanCode);
  const match =
    expected.length === actual.length &&
    crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(actual));

  if (!match) {
    await prisma.otpChallenge.update({
      where: { id: challenge.id },
      data: { attempts: { increment: 1 } },
    });
    throw new OtpError("รหัส OTP ไม่ถูกต้อง", 400, "invalid_code");
  }

  await prisma.otpChallenge.update({
    where: { id: challenge.id },
    data: { consumedAt: new Date() },
  });
  return true;
}

/**
 * Check whether a recently-verified (consumed) OTP exists for this phone+purpose
 * within a short window. Used by register/complete to confirm the phone was
 * verified in the same session without re-sending the code.
 */
async function hasRecentVerifiedOtp({ siteId, phone, purpose, withinMs = OTP_TTL_MS }) {
  purpose = normalizePurpose(purpose);
  const cleanPhone = String(phone || "").trim();
  const since = new Date(Date.now() - withinMs);
  const row = await prisma.otpChallenge.findFirst({
    where: {
      siteId,
      phone: cleanPhone,
      purpose,
      consumedAt: { gte: since },
    },
    orderBy: { consumedAt: "desc" },
  });
  return Boolean(row);
}

module.exports = {
  startOtp,
  verifyOtp,
  hasRecentVerifiedOtp,
  OtpError,
  OTP_TTL_MS,
};
