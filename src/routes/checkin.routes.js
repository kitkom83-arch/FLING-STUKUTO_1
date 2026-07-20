const express = require("express");
const auth = require("../middleware/auth");
const checkinController = require("../controllers/checkin.controller");
const { asyncHandler } = require("../middleware/errorHandler");

const router = express.Router();

router.get("/member/checkin/status", auth, asyncHandler(checkinController.status));
router.post("/member/checkin", auth, asyncHandler(checkinController.checkin));

module.exports = router;
