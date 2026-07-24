const express = require("express");
const auth = require("../middleware/auth");
const referralController = require("../controllers/referral.controller");
const { asyncHandler } = require("../middleware/errorHandler");

const router = express.Router();

router.get("/member/referral", auth, asyncHandler(referralController.myReferral));

module.exports = router;
