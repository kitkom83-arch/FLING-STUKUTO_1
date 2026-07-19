const fs = require("fs");
const express = require("express");
const path = require("path");
const cors = require("cors");
const helmet = require("helmet");
const env = require("./config/env");
const routes = require("./routes");
const adminRoutes = require("./routes/admin.routes");
const oroplayCallbackStubRoutes = require("./routes/oroplayCallbackStub.routes");
const adminController = require("./controllers/admin.controller");
const healthController = require("./controllers/health.controller");
const {
  handleOroplayBalanceStub,
  handleOroplayTransactionStub,
} = require("./controllers/oroplayCallbackStub.controller");
const siteResolver = require("./middleware/siteResolver");
const productionSurfaceGuard = require("./middleware/productionSurfaceGuard");
const adminAuth = require("./middleware/adminAuth");
const { createRateLimit } = require("./middleware/rateLimit");
const {
  readinessRateLimit,
  requireLoopbackReadiness,
} = require("./middleware/readinessAccess");
const { requestTelemetry } = require("./middleware/requestTelemetry");
const { asyncHandler, notFound, errorHandler } = require("./middleware/errorHandler");

const app = express();
const adminUiDir = path.join(__dirname, "admin-ui");
const adminPortalUiDir = path.join(__dirname, "admin-portal-ui");
const adminWheelUiDir = path.join(__dirname, "admin-wheel-ui");
const adminAuditUiDir = path.join(__dirname, "admin-audit-ui");
const memberWheelDemoUiDir = path.join(__dirname, "wheel-demo-ui");
const moneyDemoUiDir = path.join(__dirname, "money-demo-ui");
const sharedUiDir = path.join(__dirname, "shared-ui");
const mockGameUiDir = path.join(__dirname, "mock-game-ui");
const memberPortalUiDir = path.join(__dirname, "member-portal-ui");
const memberGameLobbyUiDir = path.join(__dirname, "member-game-lobby");
const memberLuckyWheelUiDir = path.join(__dirname, "..", "apps", "lucky-wheel-game", "dist");
const generalRateLimit = createRateLimit({ windowMs: 60_000, max: 300, keyPrefix: "general" });
const authRateLimit = createRateLimit({ windowMs: 15 * 60_000, max: 10, keyPrefix: "auth" });
const sensitiveRateLimit = createRateLimit({ windowMs: 60_000, max: 20, keyPrefix: "sensitive" });

function corsOrigin(origin, callback) {
  if (!origin && env.nodeEnv === "development") return callback(null, true);
  if (env.corsOrigins.includes("*") && env.nodeEnv !== "production") return callback(null, true);
  if (origin && env.corsOrigins.includes(origin)) return callback(null, true);
  return callback(null, false);
}

app.disable("x-powered-by");
app.set("trust proxy", env.trustProxy);
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        ...helmet.contentSecurityPolicy.getDefaultDirectives(),
        "img-src": ["'self'", "data:", "https:"],
      },
    },
  })
);
app.use(requestTelemetry);
app.use(
  cors({
    // Dev allows configured localhost/file clients; production must set explicit origins.
    origin: corsOrigin,
    credentials: env.corsCredentials,
  })
);
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: false }));
app.get("/health", healthController.liveness);
app.get("/api/health", asyncHandler(healthController.compatibility));
app.get(
  ["/ready", "/api/ready"],
  requireLoopbackReadiness,
  readinessRateLimit,
  asyncHandler(healthController.readiness)
);
app.use(generalRateLimit);
app.use(
  [
    "/admin/auth/login",
    "/admin/auth/mfa/verify",
    "/api/admin/auth/login",
    "/api/admin/auth/mfa/verify",
    "/api/auth/register",
    "/api/auth/login",
  ],
  authRateLimit,
);
app.use(["/api/deposits", "/api/withdrawals", "/api/member/wheel", "/api/games/launch"], sensitiveRateLimit);
app.use(productionSurfaceGuard);

function sendAdminUi(_req, res) {
  res.sendFile(path.join(adminUiDir, "index.html"));
}

function sendAdminPortalUi(_req, res) {
  res.sendFile(path.join(adminPortalUiDir, "index.html"));
}

function sendAdminWheelUi(_req, res) {
  res.sendFile(path.join(adminWheelUiDir, "index.html"));
}

function sendAdminAuditUi(_req, res) {
  res.sendFile(path.join(adminAuditUiDir, "index.html"));
}

function sendMemberWheelDemoUi(_req, res) {
  res.sendFile(path.join(memberWheelDemoUiDir, "index.html"));
}

function sendMemberMoneyDemoUi(_req, res) {
  res.sendFile(path.join(moneyDemoUiDir, "member.html"));
}

function sendMemberLuckyWheelUi(_req, res) {
  const entry = path.join(memberLuckyWheelUiDir, "index.html");
  if (!fs.existsSync(entry)) {
    return res.status(503).send("Lucky Wheel build is unavailable. Run npm run build --prefix apps/lucky-wheel-game.");
  }
  return res.sendFile(entry);
}

function sendAdminMoneyDemoUi(_req, res) {
  res.sendFile(path.join(moneyDemoUiDir, "admin.html"));
}

function sendOroplayDemoUi(_req, res) {
  res.sendFile(path.join(moneyDemoUiDir, "oroplay.html"));
}

function sendMemberPortalUi(_req, res) {
  res.sendFile(path.join(memberPortalUiDir, "index.html"));
}

function sendMemberGameLobbyUi(_req, res) {
  res.sendFile(path.join(memberGameLobbyUiDir, "index.html"));
}

function staticGetHead(route, dir, options) {
  const middleware = express.static(dir, options);
  app.use(route, (req, res, next) => {
    if (req.method !== "GET" && req.method !== "HEAD") return next();
    return middleware(req, res, next);
  });
}

app.post("/admin/auth/login", asyncHandler(adminController.login));
app.post("/admin/auth/mfa/verify", asyncHandler(adminController.verifyMfa));
app.post("/admin/auth/logout", adminAuth, asyncHandler(adminController.logout));
app.use("/admin", (req, res, next) => {
  if (req.method === "GET" || req.method === "HEAD") return next();
  return siteResolver(req, res, (error) => {
    if (error) return next(error);
    return adminRoutes(req, res, next);
  });
});

app.get(["/admin", "/admin/"], sendAdminPortalUi);
app.get(["/admin/roles", "/admin/roles/", "/admin/work-schedules", "/admin/work-schedules/"], sendAdminUi);
app.get(["/admin/audit-security", "/admin/audit-security/"], sendAdminAuditUi);
app.get(["/admin-wheel", "/admin-wheel/", "/admin/lucky-wheel", "/admin/lucky-wheel/"], sendAdminWheelUi);
app.get(["/wheel-demo", "/wheel-demo/", "/member/wheel-demo", "/member/wheel-demo/"], sendMemberWheelDemoUi);
app.get(["/member-money-demo", "/member-money-demo/"], sendMemberMoneyDemoUi);
app.get(["/member/lucky-wheel", "/member/lucky-wheel/"], sendMemberLuckyWheelUi);
app.get(["/admin-money-demo", "/admin-money-demo/"], sendAdminMoneyDemoUi);
app.get(["/oroplay-demo", "/oroplay-demo/"], sendOroplayDemoUi);
app.get(["/member", "/member/"], sendMemberPortalUi);
app.get(["/member/games", "/member/games/"], sendMemberGameLobbyUi);
staticGetHead("/admin/work-schedules", adminUiDir, { index: "index.html" });
staticGetHead("/admin/roles", adminUiDir, { index: "index.html" });
staticGetHead("/admin/audit-security", adminAuditUiDir, { index: "index.html" });
staticGetHead("/admin-wheel", adminWheelUiDir, { index: "index.html" });
staticGetHead("/admin/lucky-wheel", adminWheelUiDir, { index: "index.html" });
staticGetHead("/wheel-demo", memberWheelDemoUiDir, { index: "index.html" });
staticGetHead("/member/wheel-demo", memberWheelDemoUiDir, { index: "index.html" });
staticGetHead("/shared-ui", sharedUiDir, { index: false });
staticGetHead("/member-money-demo", moneyDemoUiDir, { index: "member.html" });
staticGetHead("/member/lucky-wheel", memberLuckyWheelUiDir, { index: "index.html" });
staticGetHead("/admin-money-demo", moneyDemoUiDir, { index: "admin.html" });
staticGetHead("/oroplay-demo", moneyDemoUiDir, { index: "oroplay.html" });
staticGetHead("/mock-game", mockGameUiDir, { index: "index.html" });
staticGetHead("/member/games", memberGameLobbyUiDir, { index: "index.html" });
staticGetHead("/member", memberPortalUiDir, { index: "index.html" });
staticGetHead("/admin", adminPortalUiDir, { index: "index.html" });
// ORO-5N: internal fail-closed OroPlay callback staging mount only.
app.use("/api/oroplay", oroplayCallbackStubRoutes);
// ORO-5S: public aliases reuse the existing fail-closed no-mutation handlers.
app.post('/api/balance', handleOroplayBalanceStub);
app.post('/api/transaction', handleOroplayTransactionStub);
app.use("/api", routes);
app.use(notFound);
app.use(errorHandler);

module.exports = app;
