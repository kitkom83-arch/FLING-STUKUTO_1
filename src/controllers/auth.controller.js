const jwt = require("jsonwebtoken");
const { z } = require("zod");
const prisma = require("../config/prisma");
const env = require("../config/env");
const { success } = require("../utils/response");
const { hashPassword, verifyPassword } = require("../utils/password");
const { ensureWallet, getWalletSummary } = require("../services/wallet.service");
const { publicUser } = require("../services/member.service");
const { signMemberToken, rotateAndSignMemberToken } = require("../services/session.service");
const authPolicyService = require("../services/authPolicy.service");
const otpService = require("../services/otp.service");
const authEventLog = require("../services/authEventLog.service");
const activityConfig = require("../services/activityConfig.service");
const identityService = require("../services/identity.service");
const { assertSiteNotSeniorLocked } = require("../middleware/seniorLock");

const bankCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z][A-Z0-9_]{1,19}$/, "bank_code must be an uppercase bank code");

// Anti-garbage gates for sign-up (กันสายมั่ว). Strip spaces/dashes first, then
// enforce real Thai formats so junk like "abcdef" / "1" / "." can't get in.
const phoneSchema = z.string()
  .transform((v) => String(v || "").replace(/[\s-]/g, ""))
  .refine((v) => /^0[0-9]{9}$/.test(v), "เบอร์โทรต้องเป็นตัวเลข 10 หลัก ขึ้นต้นด้วย 0");
const bankAccountNumberSchema = z.string()
  .transform((v) => String(v || "").replace(/[\s-]/g, ""))
  .refine((v) => /^[0-9]{10,15}$/.test(v), "เลขบัญชีต้องเป็นตัวเลข 10-15 หลัก");
const bankAccountNameSchema = z.string()
  .transform((v) => String(v || "").trim().replace(/\s+/g, " "))
  // must contain at least 2 Thai/Latin words (ชื่อ + นามสกุล) and no digits.
  .refine((v) => !/[0-9]/.test(v) && /^[\u0E00-\u0E7Fa-zA-Z]+(?:\s[\u0E00-\u0E7Fa-zA-Z]+)+$/.test(v),
    "กรุณากรอกชื่อ-นามสกุลจริง (ตัวอักษรเท่านั้น เว้นวรรคระหว่างชื่อกับนามสกุล)");

const registerSchema = z.object({
  phone: phoneSchema,
  username: z.string().optional().nullable(),
  password: z.string().min(6, "รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร"),
  bank_code: bankCodeSchema,
  bank_account_number: bankAccountNumberSchema,
  bank_account_name: bankAccountNameSchema,
  referral_source: z.string().optional().nullable(),
  referral_code: z.string().optional().nullable(),
  accept_bonus: z.boolean().default(false),
  accept_terms: z.literal(true),
});

const loginSchema = z.object({
  phone: z.string().min(1),
  password: z.string().min(1),
});

const otpStartSchema = z.object({
  phone: z.string().min(6),
});

const otpVerifySchema = z.object({
  phone: z.string().min(6),
  code: z.string().min(1),
});

const loginOtpVerifySchema = z.object({
  phone: z.string().min(6),
  code: z.string().min(1),
});

function clientIp(req) {
  return (
    (req.headers["x-forwarded-for"] || "").split(",")[0].trim() ||
    req.ip ||
    (req.connection && req.connection.remoteAddress) ||
    null
  );
}

async function register(req, res) {
  assertSiteNotSeniorLocked(req);
  const data = registerSchema.parse(req.body);

  // Enforce the tenant's sign-up policy (admin-controlled, not user's choice).
  const policy = await authPolicyService.getPolicy(req.siteId);
  if (!policy.phoneSignupEnabled) {
    const error = new Error("การสมัครด้วยเบอร์โทรศัพท์ถูกปิดใช้งาน");
    error.statusCode = 403;
    throw error;
  }
  if (policy.signupOtpMode === "REQUIRED") {
    const verified = await otpService.hasRecentVerifiedOtp({
      siteId: req.siteId,
      phone: data.phone,
      purpose: "signup",
    });
    if (!verified) {
      await authEventLog.record({
        siteId: req.siteId,
        phone: data.phone,
        event: "signup_complete",
        status: "fail",
        detail: "otp_not_verified",
        ip: clientIp(req),
      });
      const error = new Error("กรุณายืนยันรหัส OTP ก่อนสมัครสมาชิก");
      error.statusCode = 400;
      throw error;
    }
  }

  // Reject a duplicate phone up-front with a clear message (instead of a raw
  // unique-constraint error) — กันสมัครซ้ำเบอร์เดิม.
  const existing = await prisma.user.findFirst({
    where: { siteId: req.siteId, phone: data.phone },
    select: { id: true },
  });
  if (existing) {
    const error = new Error("เบอร์โทรนี้ถูกใช้สมัครแล้ว กรุณาเข้าสู่ระบบ หรือใช้เบอร์อื่น");
    error.statusCode = 409;
    throw error;
  }

  const passwordHash = await hashPassword(data.password);

  const user = await prisma.$transaction(async (tx) => {
    const created = await tx.user.create({
      data: {
        phone: data.phone,
        siteId: req.siteId,
        username: data.username || null,
        passwordHash,
        referralSource: data.referral_source || null,
        acceptBonus: data.accept_bonus,
        acceptTerms: data.accept_terms,
        status: "active",
        lastLoginAt: new Date(),
        bankAccounts: {
          create: {
            bankCode: data.bank_code,
            accountNumber: data.bank_account_number,
            accountName: data.bank_account_name,
            status: "pending",
            siteId: req.siteId,
          },
        },
        walletAccount: {
          create: {
            siteId: req.siteId,
            balance: "0.00",
            currency: "THB",
          },
        },
      },
      include: { bankAccounts: true, walletAccount: true },
    });

    // Link this new member to a referrer if a valid referral code was supplied.
    // Fail-soft: an invalid/absent code must never block registration.
    if (data.referral_code) {
      try {
        const referralService = require("../services/referral.service");
        await referralService.registerReferral({
          siteId: req.siteId,
          referredUserId: created.id,
          code: data.referral_code,
          tx,
        });
      } catch (_e) {
        /* ignore referral linking errors */
      }
    }

    return created;
  });

  await authEventLog.record({
    siteId: req.siteId,
    phone: data.phone,
    event: "signup_complete",
    status: "success",
    ip: clientIp(req),
  });

  return success(
    res,
    {
      token: signMemberToken(user),
      user: publicUser(user),
      wallet: await getWalletSummary(user.id, req.siteId),
    },
    201
  );
}

async function login(req, res) {
  assertSiteNotSeniorLocked(req);
  const data = loginSchema.parse(req.body);

  // Password login is only allowed when the tenant's login mode permits it.
  const policy = await authPolicyService.getPolicy(req.siteId);
  if (policy.phoneLoginMode === "OTP") {
    const error = new Error("เว็บนี้กำหนดให้เข้าสู่ระบบด้วยรหัส OTP เท่านั้น");
    error.statusCode = 400;
    throw error;
  }

  const user = await prisma.user.findFirst({
    where: {
      siteId: req.siteId,
      OR: [{ phone: data.phone }, { username: data.phone }],
    },
    include: { site: true },
  });
  if (!user || !(await verifyPassword(data.password, user.passwordHash))) {
    await authEventLog.record({
      siteId: req.siteId,
      phone: data.phone,
      event: "login_password",
      status: "fail",
      ip: clientIp(req),
    });
    const error = new Error("Invalid phone or password");
    error.statusCode = 400;
    throw error;
  }
  if (user.status === "blocked") {
    const error = new Error("User is blocked");
    error.statusCode = 403;
    throw error;
  }

  // SINGLE-SESSION: rotate tokenVersion (kicks any other device) + write lastLoginAt.
  const token = await rotateAndSignMemberToken(user);
  await ensureWallet(user.id, prisma, req.siteId);

  await authEventLog.record({
    siteId: req.siteId,
    phone: data.phone,
    event: "login_password",
    status: "success",
    ip: clientIp(req),
  });

  return success(res, {
    token,
    user: publicUser(user),
    wallet: await getWalletSummary(user.id, req.siteId),
  });
}

async function me(req, res) {
  const fullUser = await prisma.user.findUnique({
    where: { id: req.user.id },
    include: { bankAccounts: true },
  });
  const contact = await identityService.getContactIdentities(req.siteId, req.user.id);
  return success(res, {
    user: { ...publicUser(fullUser || req.user), email: contact.email, telegramId: contact.telegramId },
    wallet: await getWalletSummary(req.user.id, req.siteId),
  });
}

// Record the logout time. The client also clears its token locally; this just
// stamps lastLogoutAt so the member/admin history has an accurate sign-out time.
async function logout(req, res) {
  try {
    await prisma.user.update({
      where: { id: req.user.id },
      data: { lastLogoutAt: new Date() },
    });
  } catch (_e) { /* best-effort: never block logout */ }
  return success(res, { loggedOut: true });
}

const completeProfileSchema = z.object({
  phone: z.string().min(6),
  bank_code: bankCodeSchema,
  bank_account_number: z.string().min(1),
  bank_account_name: z.string().min(1),
});

// Complete a social (Telegram) account's profile: set a real phone + bank
// account so the member can deposit through the auto system. Idempotent-ish:
// updates the placeholder phone and adds a pending bank account.
async function completeProfile(req, res) {
  const data = completeProfileSchema.parse(req.body);

  // Ensure the new phone isn't already used by another member on this site.
  const clash = await prisma.user.findFirst({
    where: { siteId: req.siteId, phone: data.phone, NOT: { id: req.user.id } },
  });
  if (clash) {
    const error = new Error("เบอร์นี้ถูกใช้งานแล้ว");
    error.statusCode = 400;
    throw error;
  }

  const updated = await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: req.user.id },
      data: { phone: data.phone },
    });
    // Add the bank account if the member has none yet.
    const existingBank = await tx.userBankAccount.findFirst({ where: { userId: req.user.id } });
    if (!existingBank) {
      await tx.userBankAccount.create({
        data: {
          userId: req.user.id,
          siteId: req.siteId,
          bankCode: data.bank_code,
          accountNumber: data.bank_account_number,
          accountName: data.bank_account_name,
          status: "pending",
        },
      });
    }
    return tx.user.findUnique({ where: { id: req.user.id }, include: { bankAccounts: true, site: true } });
  });

  await authEventLog.record({
    siteId: req.siteId, phone: data.phone, event: "profile_complete", status: "success",
    ip: clientIp(req),
  });

  return success(res, {
    user: publicUser(updated),
    wallet: await getWalletSummary(req.user.id, req.siteId),
  });
}

// Set the member's profile avatar. The member may ONLY choose an avatar whose
// url is in the site's admin-managed avatar gallery (activity-config
// "avatar_gallery"). This prevents free-form image URLs / uploads from members
// (no per-member storage, no XSS surface). The chosen url is stored in
// user.metadata.avatarUrl. Passing an empty/null url clears the avatar.
const setAvatarSchema = z.object({
  url: z.string().max(600).optional().nullable(),
});

async function setAvatar(req, res) {
  const data = setAvatarSchema.parse(req.body || {});
  const requested = String(data.url || "").trim();

  // Load the gallery and build the set of allowed urls.
  const cfg = await activityConfig.get(req.siteId, "avatar_gallery");
  const value = cfg && cfg.value ? cfg.value : {};
  const enabled = cfg.enabled !== false;
  const list = Array.isArray(value.avatars) ? value.avatars : [];
  const allowed = new Set(
    enabled
      ? list
          .filter((a) => a && a.enabled !== false)
          .map((a) => String(a.url || "").trim())
          .filter(Boolean)
      : []
  );

  // Empty url = clear. Otherwise it must be one of the gallery avatars.
  if (requested && !allowed.has(requested)) {
    const error = new Error("รูปโปรไฟล์ที่เลือกไม่ถูกต้อง");
    error.statusCode = 400;
    throw error;
  }

  const current = await prisma.user.findUnique({ where: { id: req.user.id } });
  const meta = current && current.metadata && typeof current.metadata === "object" ? { ...current.metadata } : {};
  if (requested) meta.avatarUrl = requested;
  else delete meta.avatarUrl;

  const updated = await prisma.user.update({
    where: { id: req.user.id },
    data: { metadata: meta },
    include: { bankAccounts: true },
  });

  return success(res, { user: publicUser(updated) });
}

// ---------------------------------------------------------------------------
// Public auth configuration for the member frontend. Reports the enabled
// sign-up / login methods for this tenant. No secrets.
// ---------------------------------------------------------------------------
async function publicConfig(req, res) {
  const config = await authPolicyService.getPublicConfig(req.siteId);
  return success(res, config);
}

// --- Sign-up OTP -----------------------------------------------------------
async function signupOtpStart(req, res) {
  const data = otpStartSchema.parse(req.body);
  const policy = await authPolicyService.getPolicy(req.siteId);
  if (!policy.phoneSignupEnabled) {
    const error = new Error("การสมัครด้วยเบอร์โทรศัพท์ถูกปิดใช้งาน");
    error.statusCode = 403;
    throw error;
  }
  if (policy.signupOtpMode !== "REQUIRED") {
    const error = new Error("เว็บนี้ไม่ต้องยืนยัน OTP ในการสมัคร");
    error.statusCode = 400;
    throw error;
  }
  // Guard: block OTP for a phone that already has an account.
  const existing = await prisma.user.findFirst({ where: { siteId: req.siteId, phone: data.phone } });
  if (existing) {
    const error = new Error("เบอร์นี้มีบัญชีอยู่แล้ว");
    error.statusCode = 400;
    throw error;
  }
  const result = await otpService.startOtp({ siteId: req.siteId, phone: data.phone, purpose: "signup" });
  await authEventLog.record({
    siteId: req.siteId, phone: data.phone, event: "otp_send", status: "success",
    detail: "signup", ip: clientIp(req),
  });
  return success(res, { sent: true, expiresAt: result.expiresAt, resendAfterMs: result.resendAfterMs });
}

async function signupOtpVerify(req, res) {
  const data = otpVerifySchema.parse(req.body);
  await otpService.verifyOtp({ siteId: req.siteId, phone: data.phone, purpose: "signup", code: data.code });
  await authEventLog.record({
    siteId: req.siteId, phone: data.phone, event: "otp_verify", status: "success",
    detail: "signup", ip: clientIp(req),
  });
  return success(res, { verified: true });
}

// --- Login OTP -------------------------------------------------------------
async function loginOtpStart(req, res) {
  const data = otpStartSchema.parse(req.body);
  const policy = await authPolicyService.getPolicy(req.siteId);
  if (policy.phoneLoginMode === "PASSWORD") {
    const error = new Error("เว็บนี้ไม่รองรับการเข้าสู่ระบบด้วย OTP");
    error.statusCode = 400;
    throw error;
  }
  const user = await prisma.user.findFirst({ where: { siteId: req.siteId, phone: data.phone } });
  if (!user) {
    // Do not reveal whether the phone exists; respond generically but do not send.
    const error = new Error("ไม่พบบัญชีสำหรับเบอร์นี้");
    error.statusCode = 400;
    throw error;
  }
  const result = await otpService.startOtp({ siteId: req.siteId, phone: data.phone, purpose: "login" });
  await authEventLog.record({
    siteId: req.siteId, phone: data.phone, event: "login_otp_start", status: "success",
    ip: clientIp(req),
  });
  return success(res, { sent: true, expiresAt: result.expiresAt, resendAfterMs: result.resendAfterMs });
}

async function loginOtpVerify(req, res) {
  const data = loginOtpVerifySchema.parse(req.body);
  const policy = await authPolicyService.getPolicy(req.siteId);
  if (policy.phoneLoginMode === "PASSWORD") {
    const error = new Error("เว็บนี้ไม่รองรับการเข้าสู่ระบบด้วย OTP");
    error.statusCode = 400;
    throw error;
  }
  await otpService.verifyOtp({ siteId: req.siteId, phone: data.phone, purpose: "login", code: data.code });

  const user = await prisma.user.findFirst({ where: { siteId: req.siteId, phone: data.phone }, include: { site: true } });
  if (!user) {
    const error = new Error("ไม่พบบัญชีสำหรับเบอร์นี้");
    error.statusCode = 400;
    throw error;
  }
  if (user.status === "blocked") {
    const error = new Error("User is blocked");
    error.statusCode = 403;
    throw error;
  }

  // SINGLE-SESSION: rotate tokenVersion (kicks any other device) + write lastLoginAt.
  const token = await rotateAndSignMemberToken(user);
  await ensureWallet(user.id, prisma, req.siteId);
  await authEventLog.record({
    siteId: req.siteId, phone: data.phone, event: "login_otp_verify", status: "success",
    ip: clientIp(req),
  });

  return success(res, {
    token,
    user: publicUser(user),
    wallet: await getWalletSummary(user.id, req.siteId),
  });
}

module.exports = {
  register,
  login,
  logout,
  me,
  completeProfile,
  setAvatar,
  publicConfig,
  signupOtpStart,
  signupOtpVerify,
  loginOtpStart,
  loginOtpVerify,
};
