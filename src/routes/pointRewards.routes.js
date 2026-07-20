const express = require("express");
const auth = require("../middleware/auth");
const pointRewardsController = require("../controllers/pointRewards.controller");
const { asyncHandler } = require("../middleware/errorHandler");

const router = express.Router();

router.get("/member/point-rewards/status", auth, asyncHandler(pointRewardsController.status));
router.post("/member/point-rewards/claim", auth, asyncHandler(pointRewardsController.claim));

module.exports = router;
