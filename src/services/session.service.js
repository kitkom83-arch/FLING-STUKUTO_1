"use strict";

const jwt = require("jsonwebtoken");
const env = require("../config/env");

// Issue a member JWT. Shared by password, OTP and social (Telegram) logins so
// every path produces an identical token shape.
function signMemberToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      type: "member",
      phone: user.phone,
      siteId: user.siteId,
      siteCode: user.site && user.site.code,
    },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn }
  );
}

module.exports = { signMemberToken };
