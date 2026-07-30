"use strict";
// The live-casino lobby vendors (SA/Dream/Micro/PlayAce) synced with category
// "other" — move them to their proper category so members find them in the right
// lobby tab. SA/Dream/Micro/PlayAce = live casino ("live"); Poker = table ("card").
// Idempotent. Run: node scripts/fix-live-lobby-category.js
const prisma = require("../src/config/prisma");

const CATEGORY_BY_VENDOR = {
  "casino-sa": "live",
  "casino-dream": "live",
  "casino-micro": "live",
  "casino-playace": "live",
  "board-poker": "card",
};

(async () => {
  for (const [vendorCode, category] of Object.entries(CATEGORY_BY_VENDOR)) {
    const res = await prisma.game.updateMany({
      where: { providerCode: vendorCode, code: "lobby" },
      data: { category },
    });
    const cnt = await prisma.game.count({ where: { providerCode: vendorCode, code: "lobby" } });
    console.log("  ", vendorCode, "-> category:", category, "(updated", res.count, "of", cnt, ")");
  }
  console.log("DONE");
  process.exit(0);
})().catch((e) => { console.error("ERR", e && e.stack || e); process.exit(1); });
