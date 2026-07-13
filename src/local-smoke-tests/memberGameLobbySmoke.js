"use strict";

const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const app = fs.readFileSync(path.join(root, "app.js"), "utf8");
const html = fs.readFileSync(path.join(root, "member-game-lobby", "index.html"), "utf8");
const client = fs.readFileSync(path.join(root, "member-game-lobby", "app.js"), "utf8");
const styles = fs.readFileSync(path.join(root, "member-game-lobby", "styles.css"), "utf8");

function assert(value, message) {
  if (!value) throw new Error(message);
}

assert(app.includes('"/member/games"'), "member lobby route is missing");
assert(app.includes("memberGameLobbyUiDir"), "member lobby static directory is missing");
assert(
  app.includes(`"img-src": ["'self'", "data:", "https:"]`),
  "HTTPS image CSP rule is missing"
);
assert(html.includes('id="games"'), "game grid is missing");
assert(html.includes('href="/member/games/styles.css"'), "absolute lobby stylesheet path is missing");
assert(html.includes('src="/member/games/app.js"'), "absolute lobby script path is missing");
assert(client.includes('"/api/games/catalog"'), "catalog request is missing");
assert(client.includes('"X-Site-Code": siteCode'), "site header is missing");
assert(!client.includes('"/api/games/launch"'), "lobby must not use the regular launch route");
assert(client.includes('"/api/games/controlled-launch-check"'), "controlled launch request is missing");
assert(client.includes('"doomsday-rampg"'), "controlled game lock is missing");
assert(styles.includes(".game-grid"), "game grid styles are missing");

console.log("MEMBER_GAME_LOBBY_SMOKE_PASS");