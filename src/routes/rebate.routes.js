const express = require("express");
const auth = require("../middleware/auth");
const rebateController = require("../controllers/rebate.controller");
const { asyncHandler } = require("../middleware/errorHandler");

const router = express.Router();

router.get("/member/rebate/status", auth, asyncHandler(rebateController.status));
router.post("/member/rebate/claim", auth, asyncHandler(rebateController.claim));

module.exports = router;
