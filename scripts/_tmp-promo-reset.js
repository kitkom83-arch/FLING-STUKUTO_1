// Inspect / reset a member's promotion state so a promo can be re-tested.
// READ-ONLY unless RESET=1 is set. Never touches other users.
// Usage:
//   MEMBER=<id> node scripts/_tmp-promo-reset.js            # inspect only
//   MEMBER=<id> RESET=1 node scripts/_tmp-promo-reset.js    # clear promo state
const prisma = require("../src/config/prisma");

async function main() {
  const userId = process.env.MEMBER;
  const doReset = process.env.RESET === "1";
  if (!userId) { console.log("Set MEMBER=<id>"); process.exit(1); }

  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, username: true, siteId: true } });
  if (!user) { console.log("member not found"); process.exit(1); }
  console.log("MEMBER:", user.username, "site:", user.siteId);

  const wallet = await prisma.walletAccount.findFirst({ where: { userId } });
  console.log("WALLET before:", wallet ? { cash: String(wallet.cashBalance), bonus: String(wallet.bonusBalance), frozen: String(wallet.frozenCashBalance), balance: String(wallet.balance) } : "none");

  const turns = await prisma.turnoverRequirement.findMany({ where: { userId } });
  console.log("TURNOVER reqs:", turns.map(t => ({ id: t.id, status: t.status, req: String(t.requiredAmount), cur: String(t.currentAmount), promotionId: t.promotionId })));

  const claims = await prisma.promotionClaim.findMany({ where: { userId } });
  console.log("PROMO claims:", claims.map(c => ({ id: c.id, promotionId: c.promotionId, status: c.status, bonus: String(c.bonusAmount) })));

  if (!doReset) { console.log("\n(READ-ONLY. Set RESET=1 to clear.)"); await prisma.$disconnect(); return; }

  console.log("\n--- RESETTING ---");
  await prisma.$transaction(async (tx) => {
    // 1. delete turnover requirements for this user
    const dt = await tx.turnoverRequirement.deleteMany({ where: { userId } });
    console.log("deleted turnoverRequirements:", dt.count);
    // 2. delete promotion claims for this user
    const dc = await tx.promotionClaim.deleteMany({ where: { userId } });
    console.log("deleted promotionClaims:", dc.count);
    // 3. reset wallet: move frozen + bonus back to cash, so it's a clean slate
    const w = await tx.walletAccount.findFirst({ where: { userId } });
    if (w) {
      const cash = Number(w.cashBalance) + Number(w.bonusBalance) + Number(w.frozenCashBalance);
      await tx.walletAccount.update({
        where: { id: w.id },
        data: {
          cashBalance: cash.toFixed(2),
          bonusBalance: "0.00",
          frozenCashBalance: "0.00",
          balance: cash.toFixed(2),
        },
      });
      console.log("wallet reset -> all in cash:", cash.toFixed(2));
    }
  });

  const w2 = await prisma.walletAccount.findFirst({ where: { userId } });
  console.log("WALLET after:", w2 ? { cash: String(w2.cashBalance), bonus: String(w2.bonusBalance), frozen: String(w2.frozenCashBalance), balance: String(w2.balance) } : "none");
  await prisma.$disconnect();
}
main().catch((e) => { console.error(e); process.exit(1); });
