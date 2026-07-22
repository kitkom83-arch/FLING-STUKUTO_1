const express = require("express");
const auth = require("../middleware/auth");
const depositController = require("../controllers/deposit.controller");
const truemoneyController = require("../controllers/truemoneyDeposit.controller");
const { asyncHandler } = require("../middleware/errorHandler");

const router = express.Router();

router.post("/deposits", auth, asyncHandler(depositController.create));
router.get("/deposits", auth, asyncHandler(depositController.listMine));

// Slip auto-deposit: create + verify a slip in one call, or verify an existing one.
router.post("/deposits/slip", auth, asyncHandler(depositController.slipCreateAndVerify));
router.post("/deposits/slip/verify", auth, asyncHandler(depositController.slipVerifyExisting));

// TrueMoney Wallet auto-deposit: declare a transfer + reconcile, or retry.
router.post("/deposits/truemoney", auth, asyncHandler(truemoneyController.declare));
router.post("/deposits/truemoney/reconcile", auth, asyncHandler(truemoneyController.reconcile));

module.exports = router;
