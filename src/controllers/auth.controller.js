const jwt = require("jsonwebtoken");
const { z } = require("zod");
const prisma = require("../config/prisma");
const env = require("../config/env");
const { success, fail } = require("../utils/response");
const { hashPassword, verifyPassword } = require("../utils/password");
const { ensureWallet, getWalletSummary } = require("../services/wallet.service");
const { publicMemberUser } = require("../services/member.service");

const bankCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z][A-Z0-9_]{1,19}$/, "bank_code must be an uppercase bank code");

const registerSchema = z.object({
  phone: z.string().min(6),
  username: z.string().optional().nullable(),
  password: z.string().min(6),
  bank_code: bankCodeSchema,
  bank_account_number: z.string().min(1),
  bank_account_name: z.string().min(1),
  referral_source: z.string().optional().nullable(),
  accept_bonus: z.boolean().default(false),
  accept_terms: z.literal(true),
});

const loginSchema = z.object({
  phone: z.string().min(1),
  password: z.string().min(1),
});

function signMemberToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      type: "member",
      siteId: user.siteId,
      siteCode: user.site && user.site.code,
      sv: user.sessionVersion,
    },
    env.memberJwt.secret,
    {
      expiresIn: env.memberJwt.expiresIn,
      issuer: env.memberJwt.issuer,
      audience: env.memberJwt.audience,
      algorithm: env.memberJwt.algorithm,
    }
  );
}

function invalidCredentials(res) {
  return fail(res, "Invalid credentials", 401);
}

async function recordFailedLogin(user, now) {
  await prisma.$transaction(async (tx) => {
    const updated = await tx.user.update({
      where: { id: user.id },
      data: {
        failedLoginAttempts: { increment: 1 },
        lastFailedLoginAt: now,
      },
    });
    if (updated.failedLoginAttempts >= env.auth.maxFailedAttempts) {
      await tx.user.update({
        where: { id: user.id },
        data: {
          lockedUntil: new Date(now.getTime() + env.auth.lockoutMinutes * 60_000),
        },
      });
    }
  });
}

async function register(req, res) {
  const data = registerSchema.parse(req.body);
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
    return created;
  });

  return success(
    res,
    {
      token: signMemberToken(user),
      user: publicMemberUser(user),
      wallet: await getWalletSummary(user.id, req.siteId),
    },
    201
  );
}

async function login(req, res) {
  const data = loginSchema.parse(req.body);
  const user = await prisma.user.findFirst({
    where: {
      siteId: req.siteId,
      OR: [{ phone: data.phone }, { username: data.phone }],
    },
    include: { site: true },
  });
  if (!user) return invalidCredentials(res);

  const now = new Date();
  if (user.lockedUntil && user.lockedUntil > now) {
    return invalidCredentials(res);
  }
  if (user.lockedUntil && user.lockedUntil <= now) {
    await prisma.user.update({
      where: { id: user.id },
      data: { failedLoginAttempts: 0, lockedUntil: null, lastFailedLoginAt: null },
    });
    user.failedLoginAttempts = 0;
    user.lockedUntil = null;
  }

  const matched = await verifyPassword(data.password, user.passwordHash);
  if (!matched) {
    await recordFailedLogin(user, now);
    return invalidCredentials(res);
  }
  if (user.status === "blocked") return invalidCredentials(res);

  const loginUpdate = await prisma.user.updateMany({
    where: {
      id: user.id,
      siteId: req.siteId,
      status: "active",
      OR: [{ lockedUntil: null }, { lockedUntil: { lte: now } }],
    },
    data: {
      lastLoginAt: now,
      failedLoginAttempts: 0,
      lockedUntil: null,
      lastFailedLoginAt: null,
    },
  });
  if (loginUpdate.count !== 1) return invalidCredentials(res);
  await ensureWallet(user.id, prisma, req.siteId);

  return success(res, {
    token: signMemberToken(user),
    user: publicMemberUser(user),
    wallet: await getWalletSummary(user.id, req.siteId),
  });
}

async function me(req, res) {
  return success(res, {
    user: publicMemberUser(req.user),
    wallet: await getWalletSummary(req.user.id, req.siteId),
  });
}

async function logout(req, res) {
  await prisma.user.update({
    where: { id: req.user.id },
    data: { sessionVersion: { increment: 1 } },
  });
  return success(res, { revoked: true });
}

module.exports = {
  register,
  login,
  me,
  logout,
};
