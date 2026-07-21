// Recover the plaintext OTP for a session (by startToken) WITHOUT re-firing the
// webhook. Read-only brute force of the stored hash. Usage: START=<token> node ...
const { PrismaClient } = require("@prisma/client");
const crypto = require("crypto");
const p = new PrismaClient();

const START = process.env.START || "";

async function main() {
  if (!START) { console.log("pass START=<startToken>"); process.exit(1); }
  const s = await p.telegramLinkSession.findUnique({ where: { startToken: START } });
  if (!s) { console.log("no session"); process.exit(0); }
  console.log("session:", s.id, "consumed:", Boolean(s.consumedAt), "codeSent:", Boolean(s.codeHash));
  if (!s.codeHash) { console.log("no code yet"); process.exit(0); }
  for (let i = 0; i < 1000000; i++) {
    const code = String(i).padStart(6, "0");
    if (crypto.createHash("sha256").update(`${s.id}:${code}`).digest("hex") === s.codeHash) {
      console.log("CODE:" + code);
      break;
    }
  }
  process.exit(0);
}
main().catch((e) => { console.error(e.message); process.exit(1); });
