const express = require("express");
const auth = require("../middleware/auth");
const commissionController = require("../controllers/commission.controller");
const { asyncHandler } = require("../middleware/errorHandler");

const router = express.Router();

router.get("/member/commission/status", auth, asyncHandler(commissionController.status));
router.post("/member/commission/claim", auth, asyncHandler(commissionController.claim));

module.exports = router;
