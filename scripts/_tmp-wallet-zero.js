// Zero out a member's wallet + clear promo state, for a clean re-test.
// READ-ONLY unless ZERO=1. Never touches other users.
// Usage: MEMBER=<id> node scripts/_tmp-wallet-zero.js           # inspect
//        MEMBER=<id> ZERO=1 node scripts/_tmp-wallet-zero.js    # zero everything
const prisma = require("../src/config/prisma");

async function main() {
  const userId = process.env.MEMBER;
  const doZero = process.env.ZERO === "1";
  if (!userId) { console.log("Set MEMBER=<id>"); process.exit(1); }

  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, username: true } });
  if (!user) { console.log("member not found"); process.exit(1); }
  console.log("MEMBER:", user.username);

  const w = await prisma.walletAccount.findFirst({ where: { userId } });
  console.log("WALLET before:", w ? { cash: String(w.cashBalance), bonus: String(w.bonusBalance), frozen: String(w.frozenCashBalance), balance: String(w.balance) } : "none");
  const turns = await prisma.turnoverRequirement.count({ where: { userId } });
  const claims = await prisma.promotionClaim.count({ where: { userId } });
  console.log("turnoverRequirements:", turns, "| promotionClaims:", claims);

  if (!doZero) { console.log("\n(READ-ONLY. Set ZERO=1 to wipe to 0.)"); await prisma.$disconnect(); return; }

  console.log("\n--- ZEROING ---");
  await prisma.$transaction(async (tx) => {
    const dt = await tx.turnoverRequirement.deleteMany({ where: { userId } });
    const dc = await tx.promotionClaim.deleteMany({ where: { userId } });
    console.log("deleted turnoverRequirements:", dt.count, "| promotionClaims:", dc.count);
    const wa = await tx.walletAccount.findFirst({ where: { userId } });
    if (wa) {
      await tx.walletAccount.update({
        where: { id: wa.id },
        data: { cashBalance: "0.00", bonusBalance: "0.00", frozenCashBalance: "0.00", balance: "0.00" },
      });
      console.log("wallet zeroed (all pockets 0.00)");
    }
  });

  const w2 = await prisma.walletAccount.findFirst({ where: { userId } });
  console.log("WALLET after:", w2 ? { cash: String(w2.cashBalance), bonus: String(w2.bonusBalance), frozen: String(w2.frozenCashBalance), balance: String(w2.balance) } : "none");
  await prisma.$disconnect();
}
main().catch((e) => { console.error(e); process.exit(1); });
