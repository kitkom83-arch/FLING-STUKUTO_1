const express = require("express");
const authController = require("../controllers/auth.controller");
const telegramAuthController = require("../controllers/telegramAuth.controller");
const lineAuthController = require("../controllers/lineAuth.controller");
const googleAuthController = require("../controllers/googleAuth.controller");
const recoveryController = require("../controllers/recovery.controller");
const auth = require("../middleware/auth");
const { asyncHandler } = require("../middleware/errorHandler");

const router = express.Router();

router.post("/register", asyncHandler(authController.register));
router.post("/login", asyncHandler(authController.login));
// Stamp the sign-out time (best-effort). Client still clears its token locally.
router.post("/logout", auth, asyncHandler(authController.logout));

// Phone sign-up OTP (only used when the tenant's signupOtpMode = REQUIRED).
router.post("/phone/register/start", asyncHandler(authController.signupOtpStart));
router.post("/phone/register/verify", asyncHandler(authController.signupOtpVerify));

// Phone login OTP (only used when phoneLoginMode = OTP or PASSWORD_OR_OTP).
router.post("/phone/login/otp/start", asyncHandler(authController.loginOtpStart));
router.post("/phone/login/otp/verify", asyncHandler(authController.loginOtpVerify));

// Telegram Login Widget callback (verifies the signed payload with the bot
// token, then logs in / creates the member).
router.post("/telegram/verify", asyncHandler(telegramAuthController.verify));

// Telegram deep-link OTP: start -> (member presses START in bot) -> status ->
// verify. The webhook itself is mounted before siteResolver in routes/index.js.
router.post("/telegram/otp/start", asyncHandler(telegramAuthController.otpStart));
router.get("/telegram/otp/status", asyncHandler(telegramAuthController.otpStatus));
router.post("/telegram/otp/verify", asyncHandler(telegramAuthController.otpVerify));

// Password recovery via Telegram OTP (bot deep-link -> OTP -> set new password).
router.post("/recovery/telegram/start", asyncHandler(recoveryController.startTelegram));
router.get("/recovery/telegram/status", asyncHandler(recoveryController.status));
router.post("/recovery/telegram/verify", asyncHandler(recoveryController.verifyReset));

// LINE Login (OAuth 2.0 / OIDC). start -> browser redirected to LINE -> LINE
// redirects back to the frontend callback page -> frontend posts code+state here.
router.post("/line/start", asyncHandler(lineAuthController.start));
router.post("/line/callback", asyncHandler(lineAuthController.callback));

// Google Sign-In (Google Identity Services). The frontend gets an ID token
// (credential) client-side, then posts it here; we verify it with Google's
// public keys and log the member in / create the account.
router.post("/google", asyncHandler(googleAuthController.verify));

module.exports = router;
