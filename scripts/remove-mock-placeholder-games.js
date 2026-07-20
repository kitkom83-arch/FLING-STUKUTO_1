"use strict";

/**
 * remove-mock-placeholder-games.js
 * --------------------------------
 * Removes leftover mock seed games that have NO real thumbnail (empty or the
 * placeholder svg) *when a real synced game with the same name already exists*.
 *
 * Example: the old seed row providerCode "JILI" / "golden_empire" (empty
 * thumbnail) is superseded by the synced row "slot-jili" / "golden-empire"
 * (real image). We drop the empty duplicate so the member lobby shows the
 * real one with its image.
 *
 * SAFETY:
 *   - A game is only removed if ANOTHER game with the same (lowercased) name
 *     has a real https thumbnail. Unique games with no image are kept.
 *   - Skips rows that have game_sessions recorded (actually played).
 *   - DRY_RUN=1 lists what would be removed without deleting.
 *
 * Usage:
 *   DRY_RUN=1 node scripts/remove-mock-placeholder-games.js   # preview
 *   node scripts/remove-mock-placeholder-games.js             # delete
 */

const prisma = require("../src/config/prisma");

const DRY_RUN = String(process.env.DRY_RUN || "").trim() === "1";

function hasRealImage(thumb) {
  const t = String(thumb || "").trim();
  return t.length > 0 && !t.includes("game-art.svg") && /^https?:\/\//i.test(t);
}
function isEmptyImage(thumb) {
  const t = String(thumb || "").trim();
  return t.length === 0 || t.includes("game-art.svg");
}

async function main() {
  const all = await prisma.game.findMany({
    select: { id: true, providerCode: true, code: true, name: true, category: true, thumbnail: true },
  });

  // Names that have at least one real image somewhere in the catalog.
  const namesWithImage = new Set(
    all.filter((g) => hasRealImage(g.thumbnail)).map((g) => g.name.trim().toLowerCase())
  );

  // Duplicates to remove: empty-image rows whose name has a real image elsewhere.
  const mock = all.filter(
    (g) => isEmptyImage(g.thumbnail) && namesWithImage.has(g.name.trim().toLowerCase())
  );

  console.log(`Total games: ${all.length}`);
  console.log(`Names with a real image: ${namesWithImage.size}`);
  console.log(`Found ${mock.length} empty-image duplicates to remove.`);
  if (mock.length === 0) {
    await prisma.$disconnect();
    return;
  }

  mock.slice(0, 40).forEach((g) => {
    console.log(`  - ${g.providerCode} / ${g.code} = ${g.name} [${g.category}]`);
  });

  if (DRY_RUN) {
    console.log(`\n*** DRY RUN — nothing deleted. Remove DRY_RUN=1 to delete. ***`);
    await prisma.$disconnect();
    return;
  }

  // Guard: skip any game that has recorded game sessions (was actually played).
  // GameSession links to a game via (provider, gameCode).
  let playedKeys = new Set();
  try {
    const sessions = await prisma.gameSession.findMany({
      select: { provider: true, gameCode: true },
    });
    playedKeys = new Set(sessions.map((s) => `${s.provider}::${s.gameCode}`));
  } catch (_e) {
    // ignore if model differs.
  }

  const deletable = mock.filter((g) => !playedKeys.has(`${g.providerCode}::${g.code}`));
  const skipped = mock.length - deletable.length;

  const result = await prisma.game.deleteMany({
    where: { id: { in: deletable.map((g) => g.id) } },
  });

  console.log(`\nDeleted ${result.count} empty-image duplicate games.`);
  if (skipped > 0) console.log(`Skipped ${skipped} that had play history.`);

  const remaining = await prisma.game.count();
  console.log(`Games in DB now: ${remaining}.`);

  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error("Cleanup failed:", err.message);
  await prisma.$disconnect();
  process.exit(1);
});
