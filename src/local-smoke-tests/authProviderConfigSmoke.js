"use strict";

// Smoke test for the auth provider config + secret store flow (Telegram).
// Verifies: default config, set public config, set secret (encrypted + masked),
// getSecret round-trips, activation gate (blocked until tested), test -> activate.
//
// Run: node src/local-smoke-tests/authProviderConfigSmoke.js

require("dotenv").config();
const svc = require("../services/authProvider.service");
const prisma = require("../config/prisma");

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERT FAILED: ${msg}`);
  console.log(`  ok: ${msg}`);
}

async function main() {
  const siteCode = String(process.env.LOCAL_SMOKE_SITE_CODE || "PG77").toUpperCase();
  const site = await prisma.site.findUnique({ where: { code: siteCode } });
  if (!site) throw new Error(`site ${siteCode} not found`);
  const siteId = site.id;
  const provider = "telegram";

  console.log(`\n[authProviderConfigSmoke] site=${siteCode} provider=${provider}`);

  // Clean prior state so reruns are deterministic.
  await prisma.authProviderSecret.deleteMany({ where: { siteId, provider } });
  await prisma.authProviderConfig.deleteMany({ where: { siteId, provider } });

  // 1. Default config auto-created as DRAFT.
  let cfg = await svc.getConfig(siteId, provider);
  assert(cfg.status === "DRAFT", "default config is DRAFT");
  assert(cfg.hasSecret === false, "no secret initially");

  // 2. Activation blocked before any config/test.
  let blocked = false;
  try { await svc.activate(siteId, provider); } catch (e) { blocked = e.statusCode === 400; }
  assert(blocked, "activate blocked when fields missing");

  // 3. Set public config (non-secret).
  cfg = await svc.setConfig(siteId, provider, {
    environment: "test",
    publicConfig: {
      botUsername: "PG77LoginBot",
      clientId: "1234567890",
      callbackUrl: "https://staging-api.bn9.one/api/auth/telegram/callback",
      // A secret-looking field must be ignored (not in PUBLIC_FIELDS):
      clientSecret: "SHOULD_BE_DROPPED",
    },
  });
  assert(cfg.publicConfig.botUsername === "PG77LoginBot", "public config saved");
  assert(cfg.publicConfig.clientSecret === undefined, "secret-like field dropped from public config");
  assert(cfg.status === "CONFIGURED", "status CONFIGURED after setConfig");

  // 4. Set secret -> encrypted + masked.
  const realSecret = "7123456789:AAExampleBotToken_do-not-use";
  cfg = await svc.setSecret(siteId, provider, realSecret, "admin-test");
  assert(cfg.hasSecret === true, "hasSecret true after setSecret");
  assert(cfg.secretHint && cfg.secretHint.endsWith(realSecret.slice(-4)), "secret hint shows last 4");

  // secret is NOT stored in plaintext.
  const raw = await prisma.authProviderSecret.findUnique({ where: { siteId_provider: { siteId, provider } } });
  assert(raw.ciphertext !== realSecret && !raw.ciphertext.includes(realSecret), "ciphertext is not plaintext");

  // getSecret round-trips (server-side only).
  const back = await svc.getSecret(siteId, provider);
  assert(back === realSecret, "getSecret decrypts to original");

  // 5. Activation still blocked (not tested yet).
  blocked = false;
  try { await svc.activate(siteId, provider); } catch (e) { blocked = e.statusCode === 400; }
  assert(blocked, "activate blocked until tested (lastTestStatus != PASS)");

  // 6. Mark tested PASS -> TESTED, then activate.
  cfg = await svc.markTested(siteId, provider, { pass: true });
  assert(cfg.status === "TESTED", "status TESTED after pass");
  cfg = await svc.activate(siteId, provider);
  assert(cfg.status === "ACTIVE", "activate succeeds after TESTED + fields + secret");
  assert(await svc.isActive(siteId, provider), "isActive true");

  // 7. Changing config after ACTIVE resets to CONFIGURED (must re-test).
  cfg = await svc.setConfig(siteId, provider, { publicConfig: { botUsername: "PG77LoginBot2" } });
  assert(cfg.status === "CONFIGURED", "config change de-activates (CONFIGURED)");

  // Cleanup.
  await prisma.authProviderSecret.deleteMany({ where: { siteId, provider } });
  await prisma.authProviderConfig.deleteMany({ where: { siteId, provider } });

  console.log("\n[authProviderConfigSmoke] ALL PASSED\n");
}

main()
  .catch((err) => {
    console.error("\n[authProviderConfigSmoke] FAILED:", err.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
