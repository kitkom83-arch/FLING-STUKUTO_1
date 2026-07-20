const express = require("express");
const auth = require("../middleware/auth");
const shopController = require("../controllers/shop.controller");
const boxController = require("../controllers/mysteryBox.controller");
const { asyncHandler } = require("../middleware/errorHandler");

const router = express.Router();

// Shop
router.get("/member/shop/items", auth, asyncHandler(shopController.list));
router.post("/member/shop/redeem", auth, asyncHandler(shopController.redeem));

// Mystery box
router.get("/member/mystery-box/list", auth, asyncHandler(boxController.list));
router.post("/member/mystery-box/open", auth, asyncHandler(boxController.open));

module.exports = router;
