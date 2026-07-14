"use strict";

const fs = require("fs");
const path = require("path");

const authDirectory = path.join(process.cwd(), "playwright", ".auth");
const localGameAuth = path.join(authDirectory, "member-local-game.json");
const memberAuth = path.join(authDirectory, "member.json");

if (!fs.existsSync(localGameAuth)) {
  throw new Error("Playwright local member auth source is missing. Run the local game fixture first.");
}

fs.mkdirSync(authDirectory, { recursive: true });
fs.copyFileSync(localGameAuth, memberAuth);
console.log("Playwright member read-only auth fixture: PASS");
