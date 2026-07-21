// Simulate the full verify path for the LATEST linked session, using the real
// code. We can't know the plaintext code (only hash stored), so instead we test
// that the verify service reaches findOrCreate correctly by brute-checking the
// hash against the code the operator passes via CODE env.
// Usage: CODE=123456 node scripts/tg-verify-test.js
require("dotenv").config();
const { PrismaClient } = require("@prisma/client");
const crypto = require("crypto");
const telegramOtp = require("../src/services/telegramOtp.service.js");
const p = new PrismaClient();

function hashCode(sessionId, code) {
  return crypto.createHash("sha256").update(`${sessionId}:${code}`).digest("hex");
}

async function main() {
  const s = await p.telegramLinkSession.findFirst({
    where: { codeHash: { not: null }, consumedAt: null },
    orderBy: { createdAt: "desc" },
  });
  if (!s) { console.log("no linked session"); process.exit(0); }
  console.log("latest session id:", s.id, "chatId:", s.chatId, "expiresAt:", s.expiresAt.toISOString());
  console.log("expired?", new Date(s.expiresAt).getTime() < Date.now());

  const code = process.env.CODE || "";
  if (!code) { console.log("Pass CODE=<the OTP shown in Telegram> to test verify."); process.exit(0); }

  const expect = hashCode(s.id, code);
  console.log("codeHash matches CODE?", expect === s.codeHash);

  try {
    const r = await telegramOtp.verifyOtp({ siteId: s.siteId, sessionId: s.id, code });
    console.log("verifyOtp OK:", JSON.stringify(r));
  } catch (e) {
    console.log("verifyOtp ERROR:", e.code, e.message);
  }
  process.exit(0);
}
main().catch((e) => { console.error(e.message); process.exit(1); });
