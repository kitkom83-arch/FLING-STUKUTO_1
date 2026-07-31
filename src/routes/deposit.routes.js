const express = require("express");
const auth = require("../middleware/auth");
const depositRateLimit = require("../middleware/depositRateLimit");
const depositController = require("../controllers/deposit.controller");
const truemoneyController = require("../controllers/truemoneyDeposit.controller");
const truemoneyWebhookController = require("../controllers/truemoneyWebhook.controller");
const omiseDepositController = require("../controllers/omiseDeposit.controller");
const { asyncHandler } = require("../middleware/errorHandler");

const router = express.Router();

// Rate limit deposit *creation / verification* endpoints (auth runs first so we
// key by user id). Read-only listing is intentionally not limited.
const depLimit = depositRateLimit({ windowMs: 60 * 1000, max: 8 });

router.post("/deposits", auth, depLimit, asyncHandler(depositController.create));
router.get("/deposits", auth, asyncHandler(depositController.listMine));

// Slip auto-deposit: create + verify a slip in one call, or verify an existing one.
router.post("/deposits/slip", auth, depLimit, asyncHandler(depositController.slipCreateAndVerify));
router.post("/deposits/slip/verify", auth, depLimit, asyncHandler(depositController.slipVerifyExisting));

// TrueMoney Wallet auto-deposit: declare a transfer + reconcile, or retry.
router.post("/deposits/truemoney", auth, depLimit, asyncHandler(truemoneyController.declare));
router.post("/deposits/truemoney/reconcile", auth, depLimit, asyncHandler(truemoneyController.reconcile));

// TrueMoney Webhook auto-deposit: member declares a transfer (webhook may match).
router.post("/deposits/truemoney-webhook", auth, depLimit, asyncHandler(truemoneyWebhookController.declare));
// TrueMoney gift voucher (ซองของขวัญ): member redeems a gift link -> auto-credit.
router.post("/deposits/truemoney-gift", auth, depLimit, asyncHandler(truemoneyWebhookController.redeemGift));

// Omise PromptPay QR: create a charge (returns QR), or poll a pending charge.
router.post("/deposits/omise/promptpay", auth, depLimit, asyncHandler(omiseDepositController.createCharge));
router.post("/deposits/omise/poll", auth, asyncHandler(omiseDepositController.poll));

// PromptPay QR (no-gateway, generated locally): create a QR deposit + poll status.
router.post("/deposits/promptpay-qr", auth, depLimit, asyncHandler(depositController.promptpayCreate));
router.get("/deposits/promptpay-qr/status", auth, asyncHandler(depositController.promptpayStatus));
router.post("/deposits/promptpay-qr/cancel", auth, asyncHandler(depositController.promptpayCancel));

module.exports = router;
