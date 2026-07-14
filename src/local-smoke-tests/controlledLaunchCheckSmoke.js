"use strict";

const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const adapter = fs.readFileSync(path.join(root, "adapters", "game", "OroplayControlledLaunchCheckAdapter.js"), "utf8");
const controller = fs.readFileSync(path.join(root, "controllers", "game.controller.js"), "utf8");
const routes = fs.readFileSync(path.join(root, "routes", "game.routes.js"), "utf8");

function assert(value, message) {
  if (!value) throw new Error(message);
}

assert(adapter.includes('"slot-pgsoft"'), "vendor lock is missing");
assert(adapter.includes('"doomsday-rampg"'), "game lock is missing");
assert(adapter.includes('"POST auth/createtoken"'), "token operation is missing");
assert(adapter.includes('"POST user/create"'), "user create operation is missing");
assert(adapter.includes('"POST game/launch-url"'), "launch operation is missing");
assert(adapter.includes("failed with HTTP"), "HTTP status diagnostic is missing");
for (const forbidden of ["deposit", "withdraw", "balance", "transfer", "betting"]) {
  assert(!adapter.toLowerCase().includes(forbidden), `forbidden operation found: ${forbidden}`);
}
assert(controller.includes("controlledLaunchLoopbackOnly"), "loopback guard is missing");
assert(routes.includes("/games/controlled-launch-check"), "controlled route is missing");
assert(!routes.includes("auth, asyncHandler(gameController.controlledLaunch)"), "controlled route must not rely on public auth");

console.log("OROPLAY_CONTROLLED_LAUNCH_CHECK_SMOKE_PASS");