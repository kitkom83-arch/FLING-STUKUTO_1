const jwt = require("jsonwebtoken");
const env = require("../config/env");
const prisma = require("../config/prisma");
const { fail } = require("../utils/response");

async function auth(req, res, next) {
  try {
    const header = req.headers.authorization || "";
    const [scheme, token] = header.split(" ");
    if (scheme !== "Bearer" || !token) {
      return fail(res, "Authentication required", 401);
    }

    const payload = jwt.verify(token, env.jwtSecret);
    if (payload.type !== "member") {
      return fail(res, "Authentication required", 401);
    }

    if (payload.siteId && req.siteId && payload.siteId !== req.siteId) {
      return fail(res, "Token site mismatch", 403, {});
    }

    const user = await prisma.user.findFirst({
      where: { id: payload.sub, siteId: req.siteId },
    });
    if (!user) return fail(res, "Authentication required", 401);
    if (user.status === "blocked") return fail(res, "User is blocked", 403);
    if (user.status === "deleted") return fail(res, "Authentication required", 401);

    // SINGLE-SESSION: the token carries the tokenVersion (tv) it was issued with.
    // Every login bumps user.tokenVersion, so a token from an older session no
    // longer matches and is rejected here -> only the LATEST login stays valid.
    // (Legacy tokens issued before this feature have no tv; treat them as v0.)
    const tokenTv = Number(payload.tv || 0);
    const currentTv = Number(user.tokenVersion || 0);
    if (tokenTv !== currentTv) {
      return fail(res, "Session expired: logged in from another device", 401, { code: "session_superseded" });
    }

    req.user = user;
    return next();
  } catch (error) {
    return fail(res, "Authentication required", 401);
  }
}

module.exports = auth;
