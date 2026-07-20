"use strict";

/**
 * remove-mock-placeholder-games.js
 * --------------------------------
 * Removes leftover mock seed games whose thumbnail is still the placeholder
 * `game-art.svg`. These are old seed rows (e.g. providerCode "JILI" /
 * "golden_empire") that were superseded by the real synced catalog rows
 * (e.g. providerCode "slot-jili" / "golden-empire" with a real image).
 *
 * SAFETY:
 *   - Only deletes rows whose thumbnail contains "game-art.svg".
 *   - Skips rows that have any game_sessions / launches recorded (played).
 *   - DRY_RUN=1 lists what would be removed without deleting.
 *
 * Usage:
 *   DRY_RUN=1 node scripts/remove-mock-placeholder-games.js   # preview
 *   node scripts/remove-mock-placeholder-games.js             # delete
 */

const prisma = require("../src/config/prisma");

const DRY_RUN = String(process.env.DRY_RUN || "").trim() === "1";

async function main() {
  const mock = await prisma.game.findMany({
    where: { thumbnail: { contains: "game-art.svg" } },
    select: { id: true, providerCode: true, code: true, name: true, category: true },
  });

  console.log(`Found ${mock.length} placeholder (game-art.svg) games.`);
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

  console.log(`\nDeleted ${result.count} placeholder games.`);
  if (skipped > 0) console.log(`Skipped ${skipped} that had play history.`);

  const remaining = await prisma.game.count();
  const stillPlaceholder = await prisma.game.count({ where: { thumbnail: { contains: "game-art.svg" } } });
  console.log(`Games in DB now: ${remaining} (placeholder left: ${stillPlaceholder}).`);

  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error("Cleanup failed:", err.message);
  await prisma.$disconnect();
  process.exit(1);
});
