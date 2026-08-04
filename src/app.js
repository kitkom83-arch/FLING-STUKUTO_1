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
const { asyncHandler, notFound, errorHandler } = require("./middleware/errorHandler");
const { createRateLimit } = require("./middleware/rateLimit");

const app = express();

// Rate limiters (in-memory, per-IP). Trust the proxy so req.ip / X-Forwarded-For
// reflect the real client behind nginx/Cloudflare.
app.set("trust proxy", 1);
// Auth endpoints: strict, to blunt brute-force login / OTP / register abuse.
const authLimiter = createRateLimit({ windowMs: 60 * 1000, max: 12, keyPrefix: "auth", message: "พยายามเข้าสู่ระบบถี่เกินไป กรุณารอสักครู่" });
// General API: loose, to blunt floods without disturbing real users.
const apiLimiter = createRateLimit({ windowMs: 60 * 1000, max: 240, keyPrefix: "api" });
const adminUiDir = path.join(__dirname, "admin-ui");
const adminPortalUiDir = path.join(__dirname, "admin-portal-ui");
const adminWheelUiDir = path.join(__dirname, "admin-wheel-ui");
const adminAuditUiDir = path.join(__dirname, "admin-audit-ui");
const memberWheelDemoUiDir = path.join(__dirname, "wheel-demo-ui");
const moneyDemoUiDir = path.join(__dirname, "money-demo-ui");
const mockGameUiDir = path.join(__dirname, "mock-game-ui");
const adminGameCatalogUiDir = path.join(__dirname, "admin-game-catalog-ui");
const adminMoneyUiDir = path.join(__dirname, "admin-money-ui");
const adminHubUiDir = path.join(__dirname, "admin-hub-ui");
const adminHomeConfigUiDir = path.join(__dirname, "admin-home-config-ui");
const adminLoginUiDir = path.join(__dirname, "admin-login-ui");
const flingHomeUiDir = path.join(__dirname, "fling-home-ui");
const memberPortalUiDir = path.join(__dirname, "member-portal-ui");
const memberGameLobbyUiDir = path.join(__dirname, "member-game-lobby");
const memberLuckyWheelUiDir = path.join(__dirname, "..", "apps", "lucky-wheel-game", "dist");
// Public app-download landing page (share this link with customers).
const downloadLandingDir = path.join(__dirname, "download-landing");
// APK / app downloads (e.g. the Bank SMS collector app). Drop the .apk here.
const downloadsDir = path.join(__dirname, "..", "downloads");
// Admin-uploaded images (site logo/banner/background) land here, served at /uploads.
const uploadsDir = path.join(__dirname, "..", "uploads");

function corsOrigin(origin, callback) {
  if (!origin && env.nodeEnv === "development") return callback(null, true);
  if (env.corsOrigins.includes("*") && env.nodeEnv !== "production") return callback(null, true);
  if (origin && env.corsOrigins.includes(origin)) return callback(null, true);
  return callback(null, false);
}

app.disable("x-powered-by");
// gzip/brotli-style compression for text assets (app.js, style.css, JSON, HTML).
// Loaded defensively so a VPS that pulls code before `npm install` still boots.
let compression = null;
try { compression = require("compression"); } catch (_e) { compression = null; }
if (compression) {
  app.use(compression({ threshold: 1024 }));
}
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        ...helmet.contentSecurityPolicy.getDefaultDirectives(),
        "img-src": ["'self'", "data:", "https:", "blob:"],
        // Allow the Telegram Login Widget + Google Identity Services (GIS).
        // - Telegram: script from telegram.org, auth popup/iframe on oauth.telegram.org.
        // - Google Sign-In: script from accounts.google.com/gsi + gstatic, the
        //   account chooser iframe on accounts.google.com, and token/API calls.
        "script-src": ["'self'", "https://telegram.org", "https://*.telegram.org", "https://accounts.google.com", "https://apis.google.com", "https://www.gstatic.com"],
        "script-src-attr": ["'unsafe-inline'"], // widget uses data-onauth inline callback
        "frame-src": ["'self'", "https://oauth.telegram.org", "https://telegram.org", "https://www.youtube.com", "https://www.youtube-nocookie.com", "https://accounts.google.com"],
        "connect-src": ["'self'", "https://telegram.org", "https://*.telegram.org", "https://accounts.google.com"],
      },
    },
  })
);
app.use(
  cors({
    // Dev allows configured localhost/file clients; production must set explicit origins.
    origin: corsOrigin,
    credentials: true,
  })
);
// Capture the raw request body so Bank SMS device requests can be HMAC-verified
// over the exact bytes the device signed.
app.use(express.json({ limit: "8mb", verify: (req, _res, buf) => { req.rawBody = buf && buf.length ? buf.toString("utf8") : ""; } }));
app.use(express.urlencoded({ extended: false }));
app.get(["/health", "/api/health"], asyncHandler(healthController.health));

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

function sendAdminGameCatalogUi(_req, res) {
  res.sendFile(path.join(adminGameCatalogUiDir, "index.html"));
}

function sendAdminMoneyUi(_req, res) {
  res.sendFile(path.join(adminMoneyUiDir, "index.html"));
}

function sendAdminHubUi(_req, res) {
  res.sendFile(path.join(adminHubUiDir, "index.html"));
}

function sendAdminHomeConfigUi(_req, res) {
  res.sendFile(path.join(adminHomeConfigUiDir, "index.html"));
}

function sendAdminLoginUi(_req, res) {
  res.sendFile(path.join(adminLoginUiDir, "index.html"));
}

function sendFlingHomeUi(_req, res) {
  res.sendFile(path.join(flingHomeUiDir, "index.html"));
}

// Cache options for versioned SPA assets (app.js/style.css/png carry a ?v= query,
// so we can cache the files hard while keeping index.html always-fresh).
const spaAssetCache = {
  index: "index.html",
  setHeaders: (res, filePath) => {
    if (/\.html$/i.test(filePath)) {
      res.setHeader("Cache-Control", "no-cache");
    } else {
      res.setHeader("Cache-Control", "public, max-age=2592000, immutable");
    }
  },
};

function staticGetHead(route, dir, options) {
  const middleware = express.static(dir, options);
  app.use(route, (req, res, next) => {
    if (req.method !== "GET" && req.method !== "HEAD") return next();
    return middleware(req, res, next);
  });
}

app.post("/admin/auth/login", authLimiter, asyncHandler(adminController.login));

// Admin JSON API requests (GET or write) are routed through siteResolver + adminRoutes.
// Static admin UI GET requests (browser navigation for HTML/CSS/JS) fall through to the
// static handlers below. We detect API requests by an Authorization bearer header or an
// explicit JSON Accept, so browser page loads keep serving the SPA shells.
function isAdminApiRequest(req) {
  if (req.method !== "GET" && req.method !== "HEAD") return true;
  const authHeader = String(req.get("authorization") || "");
  if (/^bearer\s+/i.test(authHeader)) return true;
  const accept = String(req.get("accept") || "");
  if (accept.includes("application/json")) return true;
  return false;
}

app.use("/admin", (req, res, next) => {
  if (!isAdminApiRequest(req)) return next();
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
app.get(["/admin-games", "/admin-games/"], sendAdminGameCatalogUi);
app.get(["/admin-money", "/admin-money/"], sendAdminMoneyUi);
app.get(["/admin-hub", "/admin-hub/"], sendAdminHubUi);
app.get(["/admin-home-config", "/admin-home-config/"], sendAdminHomeConfigUi);
app.get(["/admin-login", "/admin-login/"], sendAdminLoginUi);
app.get(["/fling-home", "/fling-home/"], sendFlingHomeUi);
staticGetHead("/admin/work-schedules", adminUiDir, { index: "index.html" });
staticGetHead("/admin/roles", adminUiDir, { index: "index.html" });
staticGetHead("/admin/audit-security", adminAuditUiDir, { index: "index.html" });
staticGetHead("/admin-wheel", adminWheelUiDir, { index: "index.html" });
staticGetHead("/admin/lucky-wheel", adminWheelUiDir, { index: "index.html" });
staticGetHead("/wheel-demo", memberWheelDemoUiDir, { index: "index.html" });
staticGetHead("/member/wheel-demo", memberWheelDemoUiDir, { index: "index.html" });
staticGetHead("/member-money-demo", moneyDemoUiDir, { index: "member.html" });
staticGetHead("/member/lucky-wheel", memberLuckyWheelUiDir, { index: "index.html" });
staticGetHead("/admin-money-demo", moneyDemoUiDir, { index: "admin.html" });
staticGetHead("/oroplay-demo", moneyDemoUiDir, { index: "oroplay.html" });
staticGetHead("/mock-game", mockGameUiDir, { index: "index.html" });
staticGetHead("/member/games", memberGameLobbyUiDir, { index: "index.html" });
staticGetHead("/admin-games", adminGameCatalogUiDir, { index: "index.html" });
staticGetHead("/admin-money", adminMoneyUiDir, { index: "index.html" });
staticGetHead("/admin-hub", adminHubUiDir, { index: "index.html" });
staticGetHead("/admin-home-config", adminHomeConfigUiDir, { index: "index.html" });
staticGetHead("/admin-login", adminLoginUiDir, { index: "index.html" });
staticGetHead("/fling-home", flingHomeUiDir, { index: "index.html" });
// PWA: service worker + manifest must NOT be hard-cached (so updates land) and
// need correct MIME types. Serve them explicitly before the /member static mount.
app.get("/member/sw.js", (_req, res) => {
  res.setHeader("Content-Type", "application/javascript; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
  res.setHeader("Service-Worker-Allowed", "/member/");
  return res.sendFile(path.join(memberPortalUiDir, "sw.js"));
});
app.get("/member/manifest.webmanifest", (_req, res) => {
  res.setHeader("Content-Type", "application/manifest+json; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache");
  return res.sendFile(path.join(memberPortalUiDir, "manifest.webmanifest"));
});
staticGetHead("/member", memberPortalUiDir, spaAssetCache);
staticGetHead("/admin", adminPortalUiDir, spaAssetCache);
// Bank SMS collector app download. Serves the APK (if present) with the correct
// mime type + attachment header so the phone downloads it directly. Also a small
// info endpoint the admin panel calls to know if the APK is available + its size.
const APK_FILENAME = "pg77-bank-sms.apk";
app.get("/downloads/bank-sms/info", (_req, res) => {
  const apkPath = path.join(downloadsDir, APK_FILENAME);
  fs.stat(apkPath, (err, stat) => {
    if (err || !stat || !stat.isFile()) {
      return res.json({ success: true, data: { available: false, filename: APK_FILENAME } });
    }
    return res.json({
      success: true,
      data: {
        available: true,
        filename: APK_FILENAME,
        sizeBytes: stat.size,
        sizeMB: Math.round((stat.size / (1024 * 1024)) * 10) / 10,
        updatedAt: stat.mtime,
        url: "/downloads/bank-sms/app.apk",
      },
    });
  });
});
app.get("/downloads/bank-sms/app.apk", (_req, res) => {
  const apkPath = path.join(downloadsDir, APK_FILENAME);
  fs.stat(apkPath, (err, stat) => {
    if (err || !stat || !stat.isFile()) {
      return res.status(404).json({ success: false, message: "ยังไม่มีไฟล์แอป (APK) — กรุณาอัปโหลดที่โฟลเดอร์ downloads/" });
    }
    res.setHeader("Content-Type", "application/vnd.android.package-archive");
    res.setHeader("Content-Disposition", `attachment; filename="${APK_FILENAME}"`);
    return res.sendFile(apkPath);
  });
});

// ===== PG77 member app (TWA/APK) — โหลดตรงเหมือนแอปดัก SMS =====
const PG77_APK_FILENAME = "pg77-app.apk";
app.get("/downloads/pg77-app/info", (_req, res) => {
  const apkPath = path.join(downloadsDir, PG77_APK_FILENAME);
  fs.stat(apkPath, (err, stat) => {
    if (err || !stat || !stat.isFile()) {
      return res.json({ success: true, data: { available: false, filename: PG77_APK_FILENAME } });
    }
    return res.json({
      success: true,
      data: {
        available: true,
        filename: PG77_APK_FILENAME,
        sizeBytes: stat.size,
        sizeMB: Math.round((stat.size / (1024 * 1024)) * 10) / 10,
        updatedAt: stat.mtime,
        url: "/downloads/pg77-app/app.apk",
      },
    });
  });
});
app.get("/downloads/pg77-app/app.apk", (_req, res) => {
  const apkPath = path.join(downloadsDir, PG77_APK_FILENAME);
  fs.stat(apkPath, (err, stat) => {
    if (err || !stat || !stat.isFile()) {
      return res.status(404).json({ success: false, message: "ยังไม่มีไฟล์แอป PG77 (APK)" });
    }
    res.setHeader("Content-Type", "application/vnd.android.package-archive");
    res.setHeader("Content-Disposition", `attachment; filename="${PG77_APK_FILENAME}"`);
    return res.sendFile(apkPath);
  });
});

// หน้าแลนดิ้งดาวน์โหลดแอป (ส่งลิงก์นี้ให้ลูกค้า/เพื่อน) — /app และ /download
app.get(["/app", "/download", "/app/", "/download/"], (_req, res) => {
  res.sendFile(path.join(downloadLandingDir, "index.html"));
});
staticGetHead("/app", downloadLandingDir, { index: "index.html" });
staticGetHead("/download", downloadLandingDir, { index: "index.html" });

// Digital Asset Links — ยืนยันว่าแอป com.pg77.app เป็นเจ้าของโดเมนนี้
// ทำให้ TWA เปิดเว็บแบบเต็มจอ ไม่มีแถบ URL. ต้องเข้าถึงได้ที่
// https://<host>/.well-known/assetlinks.json
app.get("/.well-known/assetlinks.json", (_req, res) => {
  const linkPath = path.join(downloadsDir, "assetlinks.json");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache");
  fs.stat(linkPath, (err, stat) => {
    if (err || !stat || !stat.isFile()) {
      return res.status(404).json({ success: false, message: "assetlinks.json not found" });
    }
    return res.sendFile(linkPath);
  });
});

// Serve admin-uploaded images (logo/banner/background). Read-only static, GET/HEAD.
try { fs.mkdirSync(uploadsDir, { recursive: true }); } catch (_e) { /* exists */ }
staticGetHead("/uploads", uploadsDir, { maxAge: "7d", index: false });

// ORO-5N: internal fail-closed OroPlay callback staging mount only.
app.use("/api/oroplay", oroplayCallbackStubRoutes);
// ORO-5S: public aliases reuse the existing fail-closed no-mutation handlers.
app.post('/api/balance', handleOroplayBalanceStub);
app.post('/api/transaction', handleOroplayTransactionStub);
// Strict limit on member auth surfaces (login/register/OTP/social) to blunt
// brute-force + signup abuse. Applied BEFORE the general /api limiter.
app.use(["/api/auth", "/api/admin/auth"], authLimiter);
// General flood protection for the rest of the API (health already answered above).
app.use("/api", apiLimiter);
app.use("/api", routes);
app.use(notFound);
app.use(errorHandler);

module.exports = app;
