"use strict";
// Remove the COMING SOON cover from the live-casino vendors that were verified to
// launch live via gameCode="lobby" (SA/Dream/Micro/PlayAce/Poker). They are now
// playable, so they should show their real vendor logo (or letter fallback), not
// the COMING SOON placeholder. Idempotent: only deletes our placeholder value,
// never touches an admin-uploaded custom cover. Run: node scripts/unset-coming-soon-covers.js
const prisma = require("../src/config/prisma");
const oroplayAdmin = require("../src/services/oroplayAdmin.service");

const COMING_SOON = "/member/vendor-logos/coming-soon-cover.svg";
const NOW_LIVE = ["casino-sa", "casino-dream", "casino-micro", "casino-playace", "board-poker"];

(async () => {
  const sites = await prisma.site.findMany({ select: { id: true, name: true } });
  console.log("sites:", sites.length);
  for (const site of sites) {
    const cur = await oroplayAdmin.getVendorSettings(site.id);
    const covers = { ...(cur.vendorCovers || {}) };
    const removed = [];
    for (const v of NOW_LIVE) {
      // Only remove OUR placeholder — leave any admin-uploaded custom cover alone.
      if (covers[v] === COMING_SOON) { delete covers[v]; removed.push(v); }
    }
    await oroplayAdmin.setVendorSettings(
      site.id, cur.disabledVendors, cur.vendorBadges, covers, cur.vendorLogos
    );
    console.log("  site", site.name || site.id, "-> removed:", removed.join(", ") || "(none)");
  }
  console.log("DONE");
  process.exit(0);
})().catch((e) => { console.error("ERR", e && e.stack || e); process.exit(1); });
