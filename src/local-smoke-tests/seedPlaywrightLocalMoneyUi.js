"use strict";

require("dotenv").config();

const prisma = require("../config/prisma");
const { hashPassword } = require("../utils/password");
const { buildLocalDemoAdmin } = require("../utils/adminLocalAuth");

const loopbackHosts = new Set(["localhost", "127.0.0.1", "::1"]);
const modeNames = ["GAME_PROVIDER_MODE", "PAYMENT_PROVIDER_MODE", "BANK_STATEMENT_MODE", "SMS_PROVIDER_MODE", "SLIP_OCR_MODE"];
const siteCode = process.env.LOCAL_SMOKE_SITE_CODE || "PG77";
const adminUsername = "local_money_flow_admin";
const localDemoAdminId = buildLocalDemoAdmin(adminUsername).id;

function fail(message) {
  throw new Error(`P2 Local Mock blocked: ${message}`);
}

function assertLocalMockEnvironment() {
  let databaseUrl;
  try {
    databaseUrl = new URL(String(process.env.DATABASE_URL || ""));
  } catch (_error) {
    fail("DATABASE_URL is required and must be a valid loopback PostgreSQL URL.");
  }
  if (!["postgres:", "postgresql:"].includes(databaseUrl.protocol) || !loopbackHosts.has(databaseUrl.hostname.replace(/^\[|\]$/g, ""))) {
    fail("DATABASE_URL must target loopback PostgreSQL.");
  }
  if (["production", "prod"].includes(String(process.env.NODE_ENV || "").trim().toLowerCase())) {
    fail("production mode is not allowed.");
  }
  if (String(process.env.OROPLAY_ENABLED || "").trim() === "1") {
    fail("OROPLAY_ENABLED must remain disabled.");
  }
  for (const name of modeNames) {
    if (String(process.env[name] || "mock").trim().toLowerCase() !== "mock") {
      fail(`${name} must be mock.`);
    }
  }
  if (!String(process.env.LOCAL_ADMIN_PASSWORD || "").trim()) {
    fail("LOCAL_ADMIN_PASSWORD must be configured locally. Its value is not printed.");
  }
}

async function main() {
  assertLocalMockEnvironment();
  const site = await prisma.site.findUnique({ where: { code: siteCode } });
  if (!site || site.status !== "active") fail("the seeded local site must exist and be active.");

  const fixtureAdmin = await prisma.admin.upsert({
    where: { username: adminUsername },
    update: { id: localDemoAdminId, passwordHash: await hashPassword(process.env.LOCAL_ADMIN_PASSWORD), role: "super_admin", status: "active" },
    create: { id: localDemoAdminId, username: adminUsername, passwordHash: await hashPassword(process.env.LOCAL_ADMIN_PASSWORD), role: "super_admin", status: "active" },
  });
  if (fixtureAdmin.id !== localDemoAdminId) fail("local admin fixture ID must match the guarded local-demo token ID.");
  console.log("P2 local admin fixture: PASS");
}

main()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
