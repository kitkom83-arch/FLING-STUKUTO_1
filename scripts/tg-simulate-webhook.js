// Simulate a Telegram /start webhook for a given startToken, then read the OTP
// hash and reverse-search the plaintext code (0..999999) to print it. This lets
// us fully test the login flow end-to-end from the server side.
// Usage: START=<startToken> node scripts/tg-simulate-webhook.js
require("dotenv").config();
const { PrismaClient } = require("@prisma/client");
const crypto = require("crypto");
const telegramOtp = require("../src/services/telegramOtp.service.js");
const p = new PrismaClient();

const START = process.env.START || "";
const CHAT = process.env.CHAT || "999000111"; // fake chat id for a NEW telegram user

function hashCode(sessionId, code) {
  return crypto.createHash("sha256").update(`${sessionId}:${code}`).digest("hex");
}

async function main() {
  if (!START) { console.log("pass START=<startToken>"); process.exit(1); }
  const before = await p.telegramLinkSession.findUnique({ where: { startToken: START } });
  if (!before) { console.log("no session for startToken", START); process.exit(1); }
  console.log("session id:", before.id, "purpose:", before.purpose);

  // 1) simulate the webhook START press
  const r = await telegramOtp.handleStartUpdate({
    startToken: START,
    chatId: CHAT,
    username: "tester",
    displayName: "Test User",
  });
  console.log("handleStartUpdate:", JSON.stringify(r));

  // 2) read the code hash and brute-find the plaintext (6-digit)
  const s = await p.telegramLinkSession.findUnique({ where: { startToken: START } });
  console.log("linked chatId:", s.chatId, "codeHash set:", Boolean(s.codeHash));
  let found = null;
  for (let i = 0; i < 1000000; i++) {
    const code = String(i).padStart(6, "0");
    if (hashCode(s.id, code) === s.codeHash) { found = code; break; }
  }
  console.log("recovered OTP code:", found);

  // 3) verify it
  try {
    const v = await telegramOtp.verifyOtp({ siteId: s.siteId, sessionId: s.id, code: found });
    console.log("verifyOtp OK:", JSON.stringify(v));
  } catch (e) {
    console.log("verifyOtp ERROR:", e.code, e.message);
  }
  process.exit(0);
}
main().catch((e) => { console.error(e.message); process.exit(1); });
