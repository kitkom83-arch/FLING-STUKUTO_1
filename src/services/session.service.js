"use strict";

const jwt = require("jsonwebtoken");
const env = require("../config/env");
const prisma = require("../config/prisma");

// Issue a member JWT. Shared by password, OTP and social (Telegram) logins so
// every path produces an identical token shape. Embeds `tv` (tokenVersion) so
// the auth middleware can enforce a SINGLE active session per user.
function signMemberToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      type: "member",
      phone: user.phone,
      siteId: user.siteId,
      siteCode: user.site && user.site.code,
      tv: Number(user.tokenVersion || 0),
    },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn }
  );
}

// SINGLE-SESSION login: bump the user's tokenVersion (invalidating every token
// previously issued to any other device) and sign a fresh token carrying the
// new version. Every login path (password/OTP/LINE/Telegram/register) must use
// this so only the LATEST login stays valid.
async function rotateAndSignMemberToken(user, tx = prisma) {
  const updated = await tx.user.update({
    where: { id: user.id },
    data: { tokenVersion: { increment: 1 }, lastLoginAt: new Date() },
    include: { site: true },
  });
  // Preserve the site relation if the caller already loaded it.
  const merged = Object.assign({}, user, { tokenVersion: updated.tokenVersion, site: updated.site || user.site });
  return signMemberToken(merged);
}

module.exports = { signMemberToken, rotateAndSignMemberToken };
