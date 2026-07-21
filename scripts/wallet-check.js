const { PrismaClient } = require("@prisma/client");
const p = new PrismaClient();

(async () => {
  const top = await p.walletAccount.findMany({ orderBy: { updatedAt: "desc" }, take: 6 });
  for (const w of top) {
    const u = await p.user.findUnique({ where: { id: w.userId }, select: { phone: true } });
    console.log("WALLET", u ? u.phone : "?", "bal=" + w.balance.toString(), w.userId);
  }
  const target = top.find((w) => Math.abs(Number(w.balance) - 3123.12) < 0.5) || top[0];
  console.log("\n=== last 15 ledger for", target.userId, "===");
  const led = await p.walletLedger.findMany({
    where: { userId: target.userId },
    orderBy: { createdAt: "desc" },
    take: 15,
  });
  led.forEach((l) =>
    console.log(
      l.createdAt.toISOString().slice(0, 19),
      l.type,
      "amt=" + l.amount.toString(),
      "after=" + l.balanceAfter.toString(),
      l.referenceType,
      l.note || ""
    )
  );
  process.exit(0);
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
