const express = require("express");
const auth = require("../middleware/auth");
const gameController = require("../controllers/game.controller");
const { asyncHandler } = require("../middleware/errorHandler");

const router = express.Router();

router.get("/games/catalog", asyncHandler(gameController.catalog));
router.get(
  "/games/controlled-launch-check",
  gameController.controlledLaunchLoopbackOnly,
  asyncHandler(gameController.controlledLaunchStatus)
);
router.post(
  "/games/controlled-launch-check",
  gameController.controlledLaunchLoopbackOnly,
  asyncHandler(gameController.controlledLaunch)
);
router.post("/games/launch", auth, asyncHandler(gameController.launch));
router.post("/games/settle", auth, asyncHandler(gameController.settleLive));

router.get("/game/providers", auth, asyncHandler(gameController.providers));
router.get("/game/providers/:provider/games", auth, asyncHandler(gameController.games));
router.post("/game/launch/mock", auth, asyncHandler(gameController.launchMock));
router.get("/game/balance/mock", auth, asyncHandler(gameController.balanceMock));
router.post("/game/transfer-in/mock", auth, asyncHandler(gameController.transferInMock));
router.post("/game/transfer-out/mock", auth, asyncHandler(gameController.transferOutMock));
router.post("/game/play/mock", auth, asyncHandler(gameController.playMockRound));
router.get("/game/bet-history/mock", auth, asyncHandler(gameController.betHistoryMock));

module.exports = router;
