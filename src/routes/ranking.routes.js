const express = require("express");
const auth = require("../middleware/auth");
const rankingController = require("../controllers/ranking.controller");
const { asyncHandler } = require("../middleware/errorHandler");

const router = express.Router();

router.get("/member/ranking", auth, asyncHandler(rankingController.myRanking));

module.exports = router;
