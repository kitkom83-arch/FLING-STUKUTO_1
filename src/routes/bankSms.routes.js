const express = require("express");
const bankSmsController = require("../controllers/bankSms.controller");
const { asyncHandler } = require("../middleware/errorHandler");

const router = express.Router();

// Android device endpoints. Site is resolved from X-Site-Code (siteResolver).
// enroll is unsigned; the rest are HMAC-signed (verified inside the controller).
router.post("/bank-sms/devices/enroll", asyncHandler(bankSmsController.enroll));
router.post("/bank-sms/devices/heartbeat", asyncHandler(bankSmsController.heartbeat));
router.post("/bank-sms/events", asyncHandler(bankSmsController.postEvent));
router.post("/bank-sms/events/batch", asyncHandler(bankSmsController.postEventsBatch));

module.exports = router;
