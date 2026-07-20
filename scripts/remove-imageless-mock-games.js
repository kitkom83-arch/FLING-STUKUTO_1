"use strict";

/**
 * remove-imageless-mock-games.js
 * ------------------------------
 * Removes the remaining old mock seed games that have NO real image at all.
 * These are demo rows whose providerCode is an UPPERCASE mock vendor
 * (JILI, EVO, JOKER, PRAGMATIC, PG, LOTTO, ...) — the real synced OroPlay
 * games use lowercase hyphenated vendor codes (slot-jili, live-evolution, ...).
 *
 * A game is removed only if:
 *   - its thumbnail is empty / the placeholder svg (no real image), AND
 *   - its providerCode does NOT contain a hyphen (i.e. it is a mock vendor).
 *
 * SAFETY:
 *   - Skips rows with recorded game_sessions (actually played).
 *   - DRY_RUN=1 lists what would be removed without deleting.
 *
 * Usage:
 *   DRY_RUN=1 node scripts/remove-imageless-mock-games.js   # preview
 *   node scripts/remove-imageless-mock-games.js             # delete
 */

const prisma = require("../src/config/prisma");

const DRY_RUN = String(process.env.DRY_RUN || "").trim() === "1";

function isEmptyImage(thumb) {
  const t = String(thumb || "").trim();
  return t.length === 0 || t.includes("game-art.svg");
}
function isMockVendor(providerCode) {
  // Real synced vendors are lowercase + hyphen (slot-jili). Mock seed vendors
  // are UPPERCASE without a hyphen (JILI, EVO, JOKER, PRAGMATIC, LOTTO, PG).
  const v = String(providerCode || "");
  return !v.includes("-");
}

async function main() {
  const all = await prisma.game.findMany({
    select: { id: true, providerCode: true, code: true, name: true, category: true, thumbnail: true },
  });

  const mock = all.filter((g) => isEmptyImage(g.thumbnail) && isMockVendor(g.providerCode));

  console.log(`Total games: ${all.length}`);
  console.log(`Found ${mock.length} imageless mock games to remove.`);
  mock.forEach((g) => console.log(`  - ${g.providerCode} / ${g.code} = ${g.name} [${g.category}]`));

  if (mock.length === 0) {
    await prisma.$disconnect();
    return;
  }
  if (DRY_RUN) {
    console.log(`\n*** DRY RUN — nothing deleted. Remove DRY_RUN=1 to delete. ***`);
    await prisma.$disconnect();
    return;
  }

  // Guard: skip games that were actually played.
  let playedKeys = new Set();
  try {
    const sessions = await prisma.gameSession.findMany({ select: { provider: true, gameCode: true } });
    playedKeys = new Set(sessions.map((s) => `${s.provider}::${s.gameCode}`));
  } catch (_e) { /* ignore */ }

  const deletable = mock.filter((g) => !playedKeys.has(`${g.providerCode}::${g.code}`));
  const skipped = mock.length - deletable.length;

  const result = await prisma.game.deleteMany({ where: { id: { in: deletable.map((g) => g.id) } } });
  console.log(`\nDeleted ${result.count} imageless mock games.`);
  if (skipped > 0) console.log(`Skipped ${skipped} that had play history.`);
  console.log(`Games in DB now: ${await prisma.game.count()}.`);

  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error("Cleanup failed:", err.message);
  await prisma.$disconnect();
  process.exit(1);
});
