"use strict";
// Focused probe for PlayAce launch failures ("No candidate endpoint succeeded for
// createPlayer/launchGame"). Prints the raw attempt details (HTTP status + OroPlay
// body) so we can tell whether it's an OroPlay-side outage or a body-format issue.
// DELETE after use. Run on VPS: node scripts/_tmp-probe-playace.js
const oroplayLiveGame = require("../src/services/oroplayLiveGame.service");

(async () => {
  const tok = await oroplayLiveGame.getSharedToken();
  console.log("token len:", String(tok || "").length);
  const cli = oroplayLiveGame.getSharedClient();
  const player = { username: "pg77_probe_playace" };

  // 1) createPlayer — capture raw attempts
  try {
    const cp = await cli.createPlayer(tok, player);
    console.log("createPlayer OK:", JSON.stringify(cp.payload));
  } catch (e) {
    console.log("createPlayer FAILED:", e && e.message);
    if (e && e.details && e.details.attempts) {
      e.details.attempts.forEach((a) => console.log("   attempt:", JSON.stringify(a)));
    } else {
      console.log("   (no attempt details)", JSON.stringify(e && e.details || {}));
    }
  }

  // 2) launchGame casino-playace/lobby — capture raw attempts
  try {
    const lg = await cli.launchGame(tok, player, { vendorCode: "casino-playace", code: "lobby", name: "PlayAce", language: "th" });
    console.log("launchGame OK url:", lg.launchUrl);
  } catch (e) {
    console.log("launchGame FAILED:", e && e.message);
    if (e && e.details && e.details.attempts) {
      e.details.attempts.forEach((a) => console.log("   attempt:", JSON.stringify(a)));
    }
  }
  process.exit(0);
})().catch((e) => { console.error("ERR", e && e.stack || e); process.exit(1); });
