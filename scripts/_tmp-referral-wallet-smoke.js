"use strict";
// Smoke test: credit the referral pocket for a member, then redeem it to cash
// through the real service (enforcing Tab 2 rules). Cleans nothing up beyond
// the transfer it performs — run against a throwaway/test member only.
const prisma = require("../src/config/prisma");
const wallet = require("../src/services/wallet.service");
const referral = require("../src/services/referral.service");

(async () => {
  const site = await prisma.site.findFirst({ where: {}, select: { id: true } });
  const user = await prisma.user.findFirst({ where: { siteId: site.id }, select: { id: true, username: true } });
  console.log("site", site.id, "user", user.username, user.id);

  // Seed 300 into the referral pocket.
  await prisma.$transaction(async (tx) => {
    await wallet.createWalletMovement({
      tx, userId: user.id, siteId: site.id,
      type: "commission", amount: 300, walletKind: "referral",
      referenceType: "referral", referenceId: "smoke_" + Date.now(),
      createdByType: "system", createdById: null, note: "smoke seed",
    });
  });
  let s = await wallet.getWalletSummary(user.id, site.id);
  console.log("after seed  -> referral:", String(s.referralBalance), "cash:", String(s.cashBalance));

  // Read what the member API surfaces.
  const my = await referral.getMyReferral({ siteId: site.id, userId: user.id, baseUrl: "https://x" });
  console.log("api referralBalance:", my.referralBalance, "walletRule:", JSON.stringify(my.walletRule));

  // Redeem to cash.
  try {
    const out = await referral.redeemReferralWallet({ siteId: site.id, userId: user.id, amount: my.referralBalance });
    console.log("redeem result:", JSON.stringify(out));
  } catch (e) {
    console.log("redeem blocked:", e.statusCode, e.message);
  }
  s = await wallet.getWalletSummary(user.id, site.id);
  console.log("after redeem -> referral:", String(s.referralBalance), "cash:", String(s.cashBalance));
  await prisma.$disconnect();
})().catch((e) => { console.error("FAIL", e); process.exit(1); });
