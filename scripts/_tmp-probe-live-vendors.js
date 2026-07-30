"use strict";
// READ-ONLY probe: ask OroPlay games/list for the live-casino vendors that were
// synced with only a "lobby" entry, to see whether they actually expose sub-games
// (=> can be synced + launched) or truly have none (=> keep COMING SOON).
// Does NOT touch money endpoints (no launch/deposit/withdraw). Safe to run on VPS.
// DELETE after use. Run: node scripts/_tmp-probe-live-vendors.js
const oroplayLiveGame = require("../src/services/oroplayLiveGame.service");

const VENDORS = ["casino-sa", "casino-dream", "casino-micro", "casino-playace", "board-poker"];

(async () => {
  console.log("liveLaunchEnabled:", oroplayLiveGame.liveLaunchEnabled());
  let tok;
  try {
    tok = await oroplayLiveGame.getSharedToken();
    console.log("token OK (len", String(tok || "").length, ")");
  } catch (e) {
    console.error("TOKEN FAIL:", e && e.message || e);
    process.exit(1);
  }
  const cli = oroplayLiveGame.getSharedClient();
  for (const v of VENDORS) {
    try {
      const res = await cli.getGameList(tok, v);
      const games = Array.isArray(res.games) ? res.games : [];
      console.log(`\n=== ${v} === endpoint=${res.endpoint} games=${games.length}`);
      games.slice(0, 5).forEach((g) => {
        console.log("   ", JSON.stringify({ code: g.gameCode || g.code, name: g.gameName || g.name }));
      });
    } catch (e) {
      console.log(`\n=== ${v} === ERROR: ${e && e.message || e}`);
    }
  }
  console.log("\nPROBE DONE");
  process.exit(0);
})().catch((e) => { console.error("ERR", e && e.stack || e); process.exit(1); });
