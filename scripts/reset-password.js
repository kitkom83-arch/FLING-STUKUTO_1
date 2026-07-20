"use strict";

/**
 * reset-password.js
 * -----------------
 * Reset an admin or member password without hard-coding secrets.
 *
 * Usage (password is read from env so it never lands in shell history/logs):
 *   RESET_KIND=admin  RESET_USER=admin        RESET_PASS='NewPass123!' node scripts/reset-password.js
 *   RESET_KIND=member RESET_PHONE=0800000000  RESET_PASS='NewPass123!' node scripts/reset-password.js
 *
 * Optional: RESET_SITE_CODE=PG77 (defaults to PG77) to scope a member by site.
 */

const prisma = require("../src/config/prisma");
const { hashPassword } = require("../src/utils/password");

async function main() {
  const kind = String(process.env.RESET_KIND || "admin").toLowerCase();
  const pass = process.env.RESET_PASS;
  if (!pass || pass.length < 6) {
    console.error("RESET_PASS is required and must be at least 6 characters.");
    process.exit(1);
  }
  const passwordHash = await hashPassword(pass);

  if (kind === "admin") {
    const username = process.env.RESET_USER || "admin";
    const admin = await prisma.admin.findUnique({ where: { username } });
    if (!admin) {
      console.error(`Admin "${username}" not found.`);
      process.exit(2);
    }
    await prisma.admin.update({
      where: { username },
      data: { passwordHash, status: "active" },
    });
    console.log(`OK: admin "${username}" password reset (status=active).`);
  } else if (kind === "member") {
    const phone = process.env.RESET_PHONE;
    if (!phone) {
      console.error("RESET_PHONE is required for member reset.");
      process.exit(1);
    }
    const siteCode = process.env.RESET_SITE_CODE || "PG77";
    const site = await prisma.site.findFirst({ where: { code: siteCode } });
    if (!site) {
      console.error(`Site "${siteCode}" not found.`);
      process.exit(2);
    }
    const user = await prisma.user.findFirst({ where: { phone, siteId: site.id } });
    if (!user) {
      console.error(`Member phone "${phone}" not found on site "${siteCode}".`);
      process.exit(2);
    }
    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash },
    });
    console.log(`OK: member "${phone}" (site ${siteCode}) password reset.`);
  } else {
    console.error(`Unknown RESET_KIND "${kind}" (use "admin" or "member").`);
    process.exit(1);
  }
}

main()
  .catch((err) => {
    console.error("Reset failed:", err.message);
    process.exit(3);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
