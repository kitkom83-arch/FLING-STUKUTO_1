const express = require("express");
const auth = require("../middleware/auth");
const freeCreditController = require("../controllers/freeCredit.controller");
const { asyncHandler } = require("../middleware/errorHandler");

const router = express.Router();

router.get("/member/free-credit/status", auth, asyncHandler(freeCreditController.status));
router.post("/member/free-credit/claim", auth, asyncHandler(freeCreditController.claim));

module.exports = router;
