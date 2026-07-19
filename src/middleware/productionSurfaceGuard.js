const env = require("../config/env");

const deniedPrefixes = [
  "/api/oroplay",
  "/api/oroplay-demo",
  "/api/balance",
  "/api/transaction",
  "/api/member/wheel",
  "/api/games/controlled-launch-check",
  "/api/games/launch",
  "/api/game/",
  "/wheel-demo",
  "/member/wheel-demo",
  "/member-money-demo",
  "/admin-money-demo",
  "/oroplay-demo",
  "/mock-game",
  "/member/lucky-wheel",
  "/member/games",
  "/admin-wheel",
  "/admin/lucky-wheel",
];

const financialMutationPatterns = [
  /^\/api\/(?:deposits|withdrawals)$/,
  /^\/(?:api\/)?admin\/members\/[^/]+\/credit\/(?:add|remove)$/,
  /^\/(?:api\/)?admin\/deposits\/[^/]+\/(?:approve|reject)$/,
  /^\/(?:api\/)?admin\/withdrawals\/[^/]+\/(?:approve|reject|mark-paid)$/,
];

function normalizePath(value) {
  const pathname = String(value || "").split("?")[0].toLowerCase();
  if (pathname === "/") return pathname;
  return pathname.replace(/\/+$/, "");
}

function matchesDeniedPrefix(pathname, prefix) {
  const normalizedPrefix = normalizePath(prefix);
  return pathname === normalizedPrefix || pathname.startsWith(`${normalizedPrefix}/`);
}

function productionSurfaceGuard(req, res, next) {
  if (!env.isProduction) return next();

  const pathname = normalizePath(req.path);
  const method = String(req.method || "").toUpperCase();
  const deniedWrite = !["GET", "HEAD", "OPTIONS"].includes(method) &&
    financialMutationPatterns.some((pattern) => pattern.test(pathname));
  const deniedSurface = deniedPrefixes.some(
    (prefix) => matchesDeniedPrefix(pathname, prefix)
  );

  if (deniedWrite || deniedSurface) {
    return res.status(404).json({ success: false, message: "Not found" });
  }
  return next();
}

productionSurfaceGuard.normalizePath = normalizePath;
module.exports = productionSurfaceGuard;
