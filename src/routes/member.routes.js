const express = require("express");
const auth = require("../middleware/auth");
const authController = require("../controllers/auth.controller");
const { asyncHandler } = require("../middleware/errorHandler");

const router = express.Router();

router.get("/me", auth, asyncHandler(authController.me));
// Complete a social (Telegram) account's profile: real phone + bank account.
router.post("/member/complete-profile", auth, asyncHandler(authController.completeProfile));

module.exports = router;
