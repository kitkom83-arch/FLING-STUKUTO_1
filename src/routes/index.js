const express = require("express");
const healthController = require("../controllers/health.controller");
const authRoutes = require("./auth.routes");
const memberRoutes = require("./member.routes");
const walletRoutes = require("./wallet.routes");
const bankAccountRoutes = require("./bankAccount.routes");
const depositRoutes = require("./deposit.routes");
const withdrawRoutes = require("./withdraw.routes");
const promotionRoutes = require("./promotion.routes");
const gameRoutes = require("./game.routes");
const wheelRoutes = require("./wheel.routes");
const codeCenterRoutes = require("./codeCenter.routes");
const memberRewardRoutes = require("./memberReward.routes");
const checkinRoutes = require("./checkin.routes");
const rankingRoutes = require("./ranking.routes");
const freeCreditRoutes = require("./freeCredit.routes");
const pointRewardsRoutes = require("./pointRewards.routes");
const shopRoutes = require("./shop.routes");
const referralRoutes = require("./referral.routes");
const rebateRoutes = require("./rebate.routes");
const commissionRoutes = require("./commission.routes");
const tournamentRoutes = require("./tournament.routes");
const bankSmsRoutes = require("./bankSms.routes");
const oroplayDemoRoutes = require("./oroplayDemo.routes");
const adminRoutes = require("./admin.routes");
const siteResolver = require("../middleware/siteResolver");
const siteController = require("../controllers/site.controller");
const adminController = require("../controllers/admin.controller");
const { asyncHandler } = require("../middleware/errorHandler");

const router = express.Router();

router.get("/health", asyncHandler(healthController.health));
router.post("/admin/auth/login", asyncHandler(adminController.login));
// Admin 2FA step 2: exchange the short-lived challenge + code for a session.
// The challenge token itself carries the siteId, so no X-Site-Code needed.
router.post("/admin/auth/2fa/verify", asyncHandler(adminController.verifyTwoFactor));
router.use("/oroplay-demo", oroplayDemoRoutes);
// Telegram webhook has no X-Site-Code header (Telegram calls it directly). It
// resolves the site from the start-token session, so mount it BEFORE siteResolver.
const telegramAuthController = require("../controllers/telegramAuth.controller");
router.post("/auth/telegram/webhook", asyncHandler(telegramAuthController.webhook));
// TrueMoney Webhook API posts signed transfer events here. No X-Site-Code
// header (TrueMoney calls it directly); the site is in the URL path. Mount
// BEFORE siteResolver. URL given to TrueMoney: /api/webhooks/truemoney/:siteCode
const truemoneyWebhookController = require("../controllers/truemoneyWebhook.controller");
router.post("/webhooks/truemoney/:siteCode", asyncHandler(truemoneyWebhookController.receive));
// Omise (Opn) posts charge events here (no X-Site-Code; site is in the path).
const omiseDepositController = require("../controllers/omiseDeposit.controller");
router.post("/webhooks/omise/:siteCode", asyncHandler(omiseDepositController.webhook));
// Bank SMS generic webhook (Flow B). No X-Site-Code; the URL token resolves the
// site. Any bank / LINE / forwarder POSTs raw text (JSON or text/plain). Mount
// BEFORE siteResolver, with a text/plain parser so forwarder apps can POST raw.
const bankSmsController = require("../controllers/bankSms.controller");
router.post("/bank-sms/hook/:token", express.text({ type: ["text/*"], limit: "64kb" }), asyncHandler(bankSmsController.postHook));
router.use(siteResolver);
router.get("/site/config", asyncHandler(siteController.config));
router.get("/site/home-config", asyncHandler(siteController.homeConfig));
router.get("/site/help-links", asyncHandler(siteController.helpLinks));
router.get("/site/web-alerts", asyncHandler(siteController.webAlerts));
router.get("/site/featured-sections", asyncHandler(siteController.featuredSections));
router.get("/site/profile-gates", asyncHandler(siteController.profileGates));
router.get("/site/avatars", asyncHandler(siteController.avatars));
router.get("/site/register-sources", asyncHandler(siteController.registerSources));
router.get("/site/deposit-config", asyncHandler(siteController.depositConfig));
router.get("/site/articles", asyncHandler(siteController.articles));
router.get("/site/articles/:slug", asyncHandler(siteController.articleBySlug));
// Web Push (แจ้งเตือนทะลุเว็บถึงมือถือ) — public: get key + subscribe/unsubscribe.
const pushController = require("../controllers/push.controller");
router.get("/push/public-key", asyncHandler(pushController.publicKey));
router.post("/push/subscribe", asyncHandler(pushController.subscribe));
router.post("/push/unsubscribe", asyncHandler(pushController.unsubscribe));
const authController = require("../controllers/auth.controller");
router.get("/public/auth/config", asyncHandler(authController.publicConfig));
router.use("/auth", authRoutes);
router.use(memberRoutes);
router.use(walletRoutes);
router.use(bankAccountRoutes);
router.use(depositRoutes);
router.use(withdrawRoutes);
router.use(promotionRoutes);
router.use(gameRoutes);
router.use(wheelRoutes);
router.use(codeCenterRoutes);
router.use(memberRewardRoutes);
router.use(checkinRoutes);
router.use(rankingRoutes);
router.use(freeCreditRoutes);
router.use(pointRewardsRoutes);
router.use(shopRoutes);
router.use(referralRoutes);
router.use(rebateRoutes);
router.use(commissionRoutes);
router.use(tournamentRoutes);
router.use(bankSmsRoutes);
router.use("/admin", adminRoutes);

module.exports = router;
