"use strict";
// Set a "COMING SOON" cover image on the 3 placeholder lobby rooms that are not
// live yet (waiting on OroPlay creds): Evolution / Sexy Gaming / Sportsbook.
// The cover shows on the member game card (the -lobby game has no real thumbnail,
// so it falls back to this vendorCover). Idempotent: merges into each site's
// existing vendorCovers, never wipes others. Admin can still override via upload.
const prisma = require("../src/config/prisma");
const oroplayAdmin = require("../src/services/oroplayAdmin.service");

const COMING_SOON = "/member/vendor-logos/coming-soon-cover.svg";
const COVERS = {
  // Seeded extra rooms (waiting on OroPlay creds).
  "casino-evolution": COMING_SOON,
  "casino-sexy": COMING_SOON,
  "sport-isports": COMING_SOON,
  // Live-casino vendors synced with only a single "lobby" entry (no sub-games,
  // launch not live yet): SA / Dream / Micro / PlayAce / Poker.
  "casino-sa": COMING_SOON,
  "casino-dream": COMING_SOON,
  "casino-micro": COMING_SOON,
  "casino-playace": COMING_SOON,
  "board-poker": COMING_SOON,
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
