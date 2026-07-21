// Create ONE fresh test member with wallet (+ optional bank + starting credit).
// Usage: PHONE=0999999999 PASSWORD=Test1234! CREDIT=0 BANK=KBANK ACCNO=1234567890 \
//        NAME="ทดสอบ ระบบ" node scripts/create-test-member.js
const { PrismaClient } = require("@prisma/client");
const bcrypt = require("bcrypt");
const p = new PrismaClient();

const PHONE = process.env.PHONE || "0999999999";
const PASSWORD = process.env.PASSWORD || "Test1234!";
const CREDIT = Number(process.env.CREDIT || "0");
const BANK = process.env.BANK || "";
const ACCNO = process.env.ACCNO || "";
const NAME = process.env.NAME || "ทดสอบ ระบบ";

async function main() {
  const site = await p.site.findFirst({ where: { code: "PG77" } });
  if (!site) throw new Error("Site PG77 not found");

  const existing = await p.user.findFirst({ where: { siteId: site.id, phone: PHONE } });
  if (existing) { console.log("user already exists:", PHONE, existing.id); process.exit(0); }

  const passwordHash = await bcrypt.hash(PASSWORD, 10);
  const user = await p.user.create({
    data: {
      siteId: site.id,
      phone: PHONE,
      username: PHONE,
      passwordHash,
      status: "active",
      acceptTerms: true,
    },
  });

  await p.walletAccount.create({
    data: { siteId: site.id, userId: user.id, balance: CREDIT.toFixed(2), currency: "THB" },
  });

  if (BANK && ACCNO) {
    await p.userBankAccount.create({
      data: {
        siteId: site.id,
        userId: user.id,
        bankCode: BANK,
        accountNumber: ACCNO,
        accountName: NAME,
        status: "approved",
        approvedAt: new Date(),
      },
    });
  }

  console.log("=== TEST MEMBER CREATED ===");
  console.log("phone   :", PHONE);
  console.log("password:", PASSWORD);
  console.log("credit  :", CREDIT.toFixed(2));
  console.log("bank    :", BANK && ACCNO ? `${BANK} ${ACCNO} (${NAME})` : "(none)");
  console.log("userId  :", user.id);
  process.exit(0);
}

main().catch((e) => { console.error("ERROR:", e.message); process.exit(1); });
