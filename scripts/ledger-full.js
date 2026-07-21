// READ-ONLY: full wallet ledger for one phone, oldest -> newest, with running summary.
const { PrismaClient } = require("@prisma/client");
const p = new PrismaClient();

const PHONE = process.env.PHONE || "0911111111";

async function main() {
  const u = await p.user.findFirst({ where: { phone: PHONE }, select: { id: true, phone: true } });
  if (!u) { console.log("user not found", PHONE); process.exit(0); }
  const w = await p.walletAccount.findFirst({ where: { userId: u.id } });
  console.log("USER", u.phone, u.id, "current wallet =", w ? w.balance.toString() : "?");

  const led = await p.walletLedger.findMany({
    where: { userId: u.id },
    orderBy: { createdAt: "asc" },
  });
  console.log("total ledger rows:", led.length);
  console.log("");

  const sums = {};
  let firstNonGame = null;
  led.forEach((l) => {
    const amt = Number(l.amount);
    sums[l.type] = (sums[l.type] || 0) + amt;
    if (!String(l.type).startsWith("game_") && firstNonGame === null) firstNonGame = l;
  });

  // Print the first 20 rows (how balance started) + last 10
  console.log("=== FIRST 20 rows (how it started) ===");
  led.slice(0, 20).forEach((l) =>
    console.log(l.createdAt.toISOString().slice(0, 19), l.type.padEnd(22),
      "amt=" + Number(l.amount).toFixed(2).padStart(10),
      "after=" + Number(l.balanceAfter).toFixed(2).padStart(10),
      (l.referenceType || "").padEnd(28), l.note || "")
  );

  console.log("\n=== NON-GAME movements (deposits/bonus/admin/withdraw) ===");
  led.filter((l) => !String(l.type).startsWith("game_")).forEach((l) =>
    console.log(l.createdAt.toISOString().slice(0, 19), l.type.padEnd(22),
      "amt=" + Number(l.amount).toFixed(2).padStart(10),
      "after=" + Number(l.balanceAfter).toFixed(2).padStart(10),
      (l.referenceType || "").padEnd(28), l.note || "")
  );

  console.log("\n=== SUM by type ===");
  Object.entries(sums).forEach(([t, v]) => console.log(t.padEnd(24), v.toFixed(2).padStart(12)));

  process.exit(0);
}

main().catch((e) => { console.error("ERROR:", e.message); process.exit(1); });
