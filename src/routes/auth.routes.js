const express = require("express");
const authController = require("../controllers/auth.controller");
const auth = require("../middleware/auth");
const { asyncHandler } = require("../middleware/errorHandler");

const router = express.Router();

router.post("/register", asyncHandler(authController.register));
router.post("/login", asyncHandler(authController.login));
router.post("/logout", auth, asyncHandler(authController.logout));

module.exports = router;
