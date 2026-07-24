const express = require("express");
const auth = require("../middleware/auth");
const tournamentController = require("../controllers/tournament.controller");
const { asyncHandler } = require("../middleware/errorHandler");

const router = express.Router();

router.get("/member/tournaments", auth, asyncHandler(tournamentController.listMine));
router.post("/member/tournaments/:id/claim", auth, asyncHandler(tournamentController.claim));

module.exports = router;
