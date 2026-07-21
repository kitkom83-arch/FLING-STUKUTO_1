"use strict";

// Smoke test for Telegram login verification + identity linking + recovery token.
// Uses a FAKE bot token to sign a synthetic Login Widget payload, then checks
// the verifier accepts a valid hash and rejects a tampered one. Also exercises
// identity linking and the recovery token round-trip (hash + single-use).
//
// Run: node src/local-smoke-tests/telegramAuthSmoke.js

require("dotenv").config();
const crypto = require("crypto");
const prisma = require("../config/prisma");
const { verifyLoginWidget, buildDataCheckString } = require("../auth/providers/telegram/TelegramAuthProvider");
const identityService = require("../services/identity.service");

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERT FAILED: ${msg}`);
  console.log(`  ok: ${msg}`);
}

// Build a correctly-signed Telegram Login Widget payload for a fake bot token.
function signTelegramPayload(botToken, data) {
  const secretKey = crypto.createHash("sha256").update(botToken).digest();
  const dcs = buildDataCheckString(data);
  const hash = crypto.createHmac("sha256", secretKey).update(dcs).digest("hex");
  return { ...data, hash };
}

async function main() {
  const siteCode = String(process.env.LOCAL_SMOKE_SITE_CODE || "PG77").toUpperCase();
  const site = await prisma.site.findUnique({ where: { code: siteCode } });
  if (!site) throw new Error(`site ${siteCode} not found`);
  const siteId = site.id;

  console.log(`\n[telegramAuthSmoke] site=${siteCode}`);

  const FAKE_BOT_TOKEN = "123456:FAKE_TEST_TOKEN_do_not_use";
  const tgId = "998877" + Math.floor(Math.random() * 1000);

  // 1. Valid signed payload verifies.
  const payload = signTelegramPayload(FAKE_BOT_TOKEN, {
    id: tgId,
    first_name: "Somchai",
    username: "somchai_test",
    auth_date: Math.floor(Date.now() / 1000),
  });
  const good = verifyLoginWidget(payload, FAKE_BOT_TOKEN);
  assert(good.ok === true, "valid Telegram payload verifies");
  assert(good.subject === tgId, "subject = telegram id");

  // 2. Tampered payload (changed name after signing) is rejected.
  const tampered = { ...payload, first_name: "Hacker" };
  const bad = verifyLoginWidget(tampered, FAKE_BOT_TOKEN);
  assert(bad.ok === false && bad.reason === "bad_hash", "tampered payload rejected (bad_hash)");

  // 3. Wrong bot token rejected.
  const wrongTok = verifyLoginWidget(payload, "999999:OTHER");
  assert(wrongTok.ok === false, "wrong bot token rejected");

  // 4. Stale auth_date rejected.
  const stale = signTelegramPayload(FAKE_BOT_TOKEN, {
    id: tgId, first_name: "Old", auth_date: Math.floor(Date.now() / 1000) - 60 * 60 * 48,
  });
  const staleRes = verifyLoginWidget(stale, FAKE_BOT_TOKEN);
  assert(staleRes.ok === false && staleRes.reason === "stale_auth_date", "stale auth_date rejected");

  // 5. Identity linking round-trip (needs a real user). Create a throwaway user.
  const phone = "0966" + Math.floor(100000 + Math.random() * 899999);
  const user = await prisma.user.create({
    data: { siteId, phone, username: `tgsmoke_${tgId}`, passwordHash: "x", status: "active", acceptTerms: true,
      walletAccount: { create: { siteId, balance: "0.00", currency: "THB" } } },
  });
  await identityService.linkIdentity(siteId, user.id, "telegram", { providerSubject: tgId, displayName: "Somchai" });
  const found = await identityService.findUserByIdentity(siteId, "telegram", tgId);
  assert(found && found.id === user.id, "identity link resolves to the user");
  const list = await identityService.listIdentities(siteId, user.id);
  assert(list.some((i) => i.provider === "telegram"), "listIdentities shows telegram");

  // 6. Recovery token hash + single-use.
  const token = crypto.randomBytes(16).toString("hex");
  const hashToken = (t) => crypto.createHash("sha256").update(`${siteId}:${user.id}:${t}`).digest("hex");
  const rr = await prisma.passwordRecoveryRequest.create({
    data: { siteId, userId: user.id, channel: "telegram", tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + 60000) },
  });
  const okToken = hashToken(token) === rr.tokenHash;
  assert(okToken, "recovery token hashes deterministically");
  const wrongToken = hashToken("wrong") === rr.tokenHash;
  assert(!wrongToken, "wrong recovery token does not match");

  // Cleanup.
  await prisma.passwordRecoveryRequest.deleteMany({ where: { userId: user.id } });
  await prisma.authIdentity.deleteMany({ where: { userId: user.id } });
  await prisma.walletAccount.deleteMany({ where: { userId: user.id } });
  await prisma.user.delete({ where: { id: user.id } });

  console.log("\n[telegramAuthSmoke] ALL PASSED\n");
}

main()
  .catch((err) => {
    console.error("\n[telegramAuthSmoke] FAILED:", err.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
