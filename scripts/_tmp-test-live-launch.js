"use strict";
// LIVE launch test for the remaining live-casino lobby vendors (Dream/Micro/
// PlayAce/Poker). Owner-approved test credit. For each: launch -> print URL ->
// settle back. Reports which vendors return a real launch URL. DELETE after use.
// Run on VPS: node scripts/_tmp-test-live-launch.js
const prisma = require("../src/config/prisma");
const oroplayLiveGame = require("../src/services/oroplayLiveGame.service");
const walletService = require("../src/services/wallet.service");

const VENDORS = ["casino-dream", "casino-micro", "casino-playace", "board-poker"];

(async () => {
  console.log("liveLaunchEnabled:", oroplayLiveGame.liveLaunchEnabled());
  const site = await prisma.site.findFirst({ where: { code: "PG77" }, select: { id: true, code: true } });
  const acct = await prisma.walletAccount.findFirst({
    where: { siteId: site.id, cashBalance: { gt: 0 } },
    orderBy: { cashBalance: "desc" },
    select: { userId: true, cashBalance: true },
  });
  if (!acct) { console.error("no member with cash on PG77"); process.exit(1); }
  const user = await prisma.user.findUnique({ where: { id: acct.userId }, include: { site: true } });
  console.log("test member:", user.username, "cash:", String(acct.cashBalance), "\n");

  const results = {};
  for (const vendor of VENDORS) {
    let url = null, err = null;
    try {
      const r = await oroplayLiveGame.launchLiveGame({
        user, siteId: site.id, siteCode: site.code,
        vendorCode: vendor, gameCode: "lobby", gameName: vendor, language: "th",
      });
      url = r.launchUrl;
    } catch (e) { err = (e && e.statusCode ? e.statusCode + " " : "") + (e && e.message || e); }
    // settle back after each launch
    try { await oroplayLiveGame.settleLiveGame({ user, siteId: site.id, siteCode: site.code }); } catch (_e) {}
    results[vendor] = url ? "OK: " + url.slice(0, 70) : "FAIL: " + err;
    console.log(vendor, "->", results[vendor], "\n");
  }

  const after = await walletService.getWalletSummary(user.id, site.id);
  console.log("FINAL wallet: cash=", String(after.cashBalance), "bonus=", String(after.bonusBalance));
  console.log("\nSUMMARY:");
  for (const v of VENDORS) console.log("  ", v, "->", results[v].startsWith("OK") ? "WORKS ✅" : "FAILED ❌");
  process.exit(0);
})().catch((e) => { console.error("ERR", e && e.stack || e); process.exit(1); });
