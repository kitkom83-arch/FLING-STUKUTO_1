"use strict";
// Set a "COMING SOON" cover image on the 3 placeholder lobby rooms that are not
// live yet (waiting on OroPlay creds): Evolution / Sexy Gaming / Sportsbook.
// The cover shows on the member game card (the -lobby game has no real thumbnail,
// so it falls back to this vendorCover). Idempotent: merges into each site's
// existing vendorCovers, never wipes others. Admin can still override via upload.
const prisma = require("../src/config/prisma");
const oroplayAdmin = require("../src/services/oroplayAdmin.service");

const COMING_SOON = "/member/vendor-logos/coming-soon-cover.svg";
// ONLY the seeded rooms that truly have no live launch yet (waiting on OroPlay
// creds). SA/Dream/Micro/PlayAce/Poker were verified to launch live via
// gameCode="lobby", so they are NOT here (see unset-coming-soon-covers.js).
const COVERS = {
  "casino-evolution": COMING_SOON,
  "casino-sexy": COMING_SOON,
  "sport-isports": COMING_SOON,
};

(async () => {
  const sites = await prisma.site.findMany({ select: { id: true, name: true } });
  console.log("sites:", sites.length);
  for (const site of sites) {
    const cur = await oroplayAdmin.getVendorSettings(site.id);
    // Force our COMING SOON cover onto the 3 not-live rooms; keep every other
    // vendor's existing cover untouched.
    const mergedCovers = { ...(cur.vendorCovers || {}), ...COVERS };
    const saved = await oroplayAdmin.setVendorSettings(
      site.id,
      cur.disabledVendors,
      cur.vendorBadges,
      mergedCovers,
      cur.vendorLogos
    );
    const has = Object.keys(COVERS).filter((k) => saved.vendorCovers[k]);
    console.log("  site", site.name || site.id, "-> covers set:", has.join(", "));
  }
  console.log("DONE");
  process.exit(0);
})().catch((e) => { console.error("ERR", e && e.stack || e); process.exit(1); });
