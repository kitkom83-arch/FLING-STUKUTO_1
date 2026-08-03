"use strict";
// Seed default logos for the 3 extra lobby rooms (Evolution / Sexy / Sportsbook)
// so they show a proper image on the vendor rail instead of letter initials.
// Points at our own bundled static SVGs served at /member/vendor-logos/*.svg.
// Idempotent: merges into each site's existing vendorLogos, never wipes others.
// Admins can still override these via the game-settings upload UI.
const prisma = require("../src/config/prisma");
const oroplayAdmin = require("../src/services/oroplayAdmin.service");

const LOGOS = {
  "casino-evolution": "/member/vendor-logos/casino-evolution.svg",
  "casino-sexy": "/member/vendor-logos/casino-sexy.svg",
  "sport-isports": "/member/vendor-logos/sport-isports.svg",
};

(async () => {
  const sites = await prisma.site.findMany({ select: { id: true, name: true } });
  console.log("sites:", sites.length);
  for (const site of sites) {
    const cur = await oroplayAdmin.getVendorSettings(site.id);
    // Only add our defaults for vendors that don't already have a custom logo.
    const mergedLogos = { ...LOGOS, ...(cur.vendorLogos || {}) };
    const saved = await oroplayAdmin.setVendorSettings(
      site.id,
      cur.disabledVendors,
      cur.vendorBadges,
      cur.vendorCovers,
      mergedLogos
    );
    const has = Object.keys(LOGOS).filter((k) => saved.vendorLogos[k]);
    console.log("  site", site.name || site.id, "-> logos set:", has.join(", "));
  }
  console.log("DONE");
  process.exit(0);
})().catch((e) => { console.error("ERR", e && e.stack || e); process.exit(1); });
