"use strict";
// Seed extra lobby-only provider rooms for products that OroPlay lists officially
// but that don't arrive through the catalog games/list sync:
//   - Evolution   (Live Casino)  -> category "live"
//   - Sexy Gaming (Live Casino)  -> category "live"
//   - Sportsbook  (Isports API)  -> category "sport"
// Each is one lobby entry so members see the product immediately. Idempotent:
// re-running only updates names, never duplicates. NO OroPlay call, NO migration.
const prisma = require("../src/config/prisma");

const EXTRA_PROVIDERS = [
  { code: "casino-evolution", name: "Evolution", category: "live", gameName: "Evolution Live" },
  { code: "casino-sexy", name: "Sexy Gaming", category: "live", gameName: "Sexy Gaming Live" },
  { code: "sport-isports", name: "Sportsbook", category: "sport", gameName: "แทงกีฬา / Sportsbook" },
];

(async () => {
  let created = 0;
  let updated = 0;
  for (const p of EXTRA_PROVIDERS) {
    const provider = await prisma.gameProvider.upsert({
      where: { code: p.code },
      update: { name: p.name },
      create: { code: p.code, name: p.name, status: "active" },
    });
    const gameCode = p.code + "-lobby";
    const existing = await prisma.game.findUnique({
      where: { providerCode_code: { providerCode: p.code, code: gameCode } },
    });
    if (existing) {
      await prisma.game.update({
        where: { id: existing.id },
        data: { name: p.gameName, category: p.category, providerId: provider.id },
      });
      updated += 1;
    } else {
      await prisma.game.create({
        data: {
          providerId: provider.id,
          providerCode: p.code,
          code: gameCode,
          name: p.gameName,
          category: p.category,
          status: "active",
        },
      });
      created += 1;
    }
    const cnt = await prisma.game.count({ where: { providerCode: p.code, status: "active" } });
    console.log("  ", p.code, "(" + p.category + ") =", cnt, "active");
  }
  const total = await prisma.game.count({ where: { status: "active" } });
  const provCount = (await prisma.game.groupBy({ by: ["providerCode"], where: { status: "active" }, _count: { _all: true } })).length;
  console.log("SEED DONE — created:", created, "updated:", updated);
  console.log("TOTAL active games:", total, "| providers:", provCount);
  process.exit(0);
})().catch((e) => { console.error("ERR", e && e.stack || e); process.exit(1); });
