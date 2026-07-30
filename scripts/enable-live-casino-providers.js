"use strict";
// Enable the 5 verified live-casino vendors (SA/Dream/Micro/PlayAce/Poker) in
// SiteGameProviderConfig so the public launch guard requireActiveProvider() lets
// members launch them. Copies walletMode/agentCode from an existing active config
// on the same site (so they match the working slot providers). Idempotent.
// Run: node scripts/enable-live-casino-providers.js
const prisma = require("../src/config/prisma");

const VENDORS = {
  "casino-sa": "SA Gaming",
  "casino-dream": "Dream Gaming",
  "casino-micro": "Micro Gaming",
  "casino-playace": "PlayAce",
  "board-poker": "Poker",
};

(async () => {
  const sites = await prisma.site.findMany({ select: { id: true, name: true } });
  console.log("sites:", sites.length);
  for (const site of sites) {
    // Borrow settings from an existing active provider on this site (e.g. slot-pgsoft).
    const ref = await prisma.siteGameProviderConfig.findFirst({
      where: { siteId: site.id, status: "active" },
      select: { agentCode: true, apiBaseUrl: true, walletMode: true, callbackPath: true },
    });
    const done = [];
    for (const [providerCode, displayName] of Object.entries(VENDORS)) {
      await prisma.siteGameProviderConfig.upsert({
        where: { siteId_providerCode: { siteId: site.id, providerCode } },
        update: { status: "active", displayName },
        create: {
          siteId: site.id,
          providerCode,
          displayName,
          status: "active",
          walletMode: (ref && ref.walletMode) || "transfer",
          agentCode: ref && ref.agentCode,
          apiBaseUrl: ref && ref.apiBaseUrl,
          callbackPath: ref && ref.callbackPath,
        },
      });
      done.push(providerCode);
    }
    console.log("  site", site.name || site.id, "-> active:", done.join(", "));
  }
  console.log("DONE");
  process.exit(0);
})().catch((e) => { console.error("ERR", e && e.stack || e); process.exit(1); });
