const jwt = require("jsonwebtoken");
const env = require("../config/env");
const prisma = require("../config/prisma");
const { fail } = require("../utils/response");
const {
  localAdminLoginAllowed,
  isLocalDemoAdminTokenAllowed,
  buildLocalDemoAdminFromToken,
} = require("../utils/adminLocalAuth");

async function adminAuth(req, res, next) {
  try {
    const header = req.headers.authorization || "";
    const [scheme, token] = header.split(" ");
    if (scheme !== "Bearer" || !token) {
      return fail(res, "Admin authentication required", 401);
    }

    const payload = jwt.verify(token, env.jwtSecret);
    if (isLocalDemoAdminTokenAllowed(payload)) {
      let admin = null;
      try {
        if (payload.username) {
          admin = await prisma.admin.findUnique({
            where: { username: payload.username },
            select: { id: true, username: true, role: true, status: true, createdAt: true, lastLoginAt: true },
          });
        }
      } catch (_error) {
        admin = null;
      }
      const resolvedAdmin = admin && admin.status === "active" ? admin : buildLocalDemoAdminFromToken(payload);
      if (!resolvedAdmin) return fail(res, "Admin authentication required", 401);
      req.admin = resolvedAdmin;
      return next();
    }

    if (!localAdminLoginAllowed() && payload.type === "admin-local") {
      return fail(res, "Admin authentication required", 401);
    }

    if (payload.type !== "admin") {
      return fail(res, "Admin authentication required", 401);
    }

    const admin = await prisma.admin.findUnique({ where: { id: payload.sub } });
    if (!admin) return fail(res, "Admin authentication required", 401);
    if (admin.status !== "active") return fail(res, "Admin is not active", 403);

    req.admin = admin;
    return next();
  } catch (error) {
    return fail(res, "Admin authentication required", 401);
  }
}

module.exports = adminAuth;
