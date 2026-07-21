const express = require("express");
const authController = require("../controllers/auth.controller");
const { asyncHandler } = require("../middleware/errorHandler");

const router = express.Router();

router.post("/register", asyncHandler(authController.register));
router.post("/login", asyncHandler(authController.login));

// Phone sign-up OTP (only used when the tenant's signupOtpMode = REQUIRED).
router.post("/phone/register/start", asyncHandler(authController.signupOtpStart));
router.post("/phone/register/verify", asyncHandler(authController.signupOtpVerify));

// Phone login OTP (only used when phoneLoginMode = OTP or PASSWORD_OR_OTP).
router.post("/phone/login/otp/start", asyncHandler(authController.loginOtpStart));
router.post("/phone/login/otp/verify", asyncHandler(authController.loginOtpVerify));

module.exports = router;
