"use strict";
// LIVE launch test for SA Gaming (gameCode="lobby"). Approved by owner to use
// test credit. Flow: pick a member with credit -> launchLiveGame(casino-sa/lobby)
// -> print the real launch URL -> settleLiveGame to pull credit back -> report
// wallet before/after so no credit is stranded. settle is idempotent/safe.
// DELETE after use. Run on VPS: node scripts/_tmp-test-sa-launch.js
const prisma = require("../src/config/prisma");
const oroplayLiveGame = require("../src/services/oroplayLiveGame.service");
const walletService = require("../src/services/wallet.service");

const VENDOR = process.env.TEST_VENDOR || "casino-sa";
const GAMECODE = "lobby";

(async () => {
  console.log("liveLaunchEnabled:", oroplayLiveGame.liveLaunchEnabled());
  // Find a PG77 member that has some cash balance to fund the transfer.
  const site = await prisma.site.findFirst({ where: { code: "PG77" }, select: { id: true, code: true } });
  if (!site) { console.error("no PG77 site"); process.exit(1); }

  const accounts = await prisma.walletAccount.findMany({
    where: { siteId: site.id, cashBalance: { gt: 0 } },
    orderBy: { cashBalance: "desc" },
    take: 5,
    select: { userId: true, cashBalance: true, bonusBalance: true },
  });
  if (!accounts.length) { console.error("no member with cash balance on PG77"); process.exit(1); }

  const acct = accounts[0];
  const user = await prisma.user.findUnique({ where: { id: acct.userId }, include: { site: true } });
  console.log("test member:", user.id, "username:", user.username, "cash:", String(acct.cashBalance));

  const before = await walletService.getWalletSummary(user.id, site.id);
  console.log("BEFORE wallet: cash=", String(before.cashBalance), "bonus=", String(before.bonusBalance));

  let launchRes;
  try {
    launchRes = await oroplayLiveGame.launchLiveGame({
      user, siteId: site.id, siteCode: site.code,
      vendorCode: VENDOR, gameCode: GAMECODE, gameName: VENDOR, language: "th",
    });
    console.log("LAUNCH OK: transferred=", launchRes.transferred);
    console.log("LAUNCH URL:", launchRes.launchUrl);
  } catch (e) {
    console.error("LAUNCH FAILED:", e && e.statusCode, e && e.message);
  }

  // Always settle to reclaim any credit pushed into OroPlay.
  try {
    const settle = await oroplayLiveGame.settleLiveGame({ user, siteId: site.id, siteCode: site.code });
    console.log("SETTLE:", JSON.stringify(settle));
  } catch (e) {
    console.error("SETTLE ERROR:", e && e.message);
  }

  const after = await walletService.getWalletSummary(user.id, site.id);
  console.log("AFTER wallet: cash=", String(after.cashBalance), "bonus=", String(after.bonusBalance));
  const diff = Number(after.cashBalance) - Number(before.cashBalance) + (Number(after.bonusBalance) - Number(before.bonusBalance));
  console.log("NET wallet change (should be ~0):", diff.toFixed(2));
  console.log("\nRESULT:", launchRes && launchRes.launchUrl ? "SA LAUNCH WORKS ✅" : "SA LAUNCH FAILED ❌");
  process.exit(0);
})().catch((e) => { console.error("ERR", e && e.stack || e); process.exit(1); });
