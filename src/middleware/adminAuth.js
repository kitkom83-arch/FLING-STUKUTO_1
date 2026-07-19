const jwt = require("jsonwebtoken");
const env = require("../config/env");
const prisma = require("../config/prisma");
const { fail } = require("../utils/response");

async function adminAuth(req, res, next) {
  try {
    const header = req.headers.authorization || "";
    const [scheme, token] = header.split(" ");
    if (scheme !== "Bearer" || !token) {
      return fail(res, "Admin authentication required", 401);
    }

    const payload = jwt.verify(token, env.adminJwt.secret, {
      algorithms: [env.adminJwt.algorithm],
      issuer: env.adminJwt.issuer,
      audience: env.adminJwt.audience,
    });
    if (
      payload.type !== "admin" ||
      typeof payload.sub !== "string" ||
      !payload.sub.trim() ||
      !Number.isInteger(payload.sv)
    ) {
      return fail(res, "Admin authentication required", 401);
    }

    const admin = await prisma.admin.findUnique({ where: { id: payload.sub } });
    if (!admin || admin.status !== "active" || admin.sessionVersion !== payload.sv) {
      return fail(res, "Admin authentication required", 401);
    }

    req.admin = admin;
    req.adminToken = payload;
    return next();
  } catch (error) {
    return fail(res, "Admin authentication required", 401);
  }
}

module.exports = adminAuth;
