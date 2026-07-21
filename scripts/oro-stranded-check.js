// READ-ONLY: report our wallet balance vs OroPlay stranded balance per user.
// Does NOT move money. Uses the real service helpers so playerCode + client match.
const { PrismaClient } = require("@prisma/client");
const svc = require("../src/services/oroplayLiveGame.service.js");
const client = require("../src/game-provider-oroplay/oroplayProductionTransferClient.js");

const p = new PrismaClient();

async function main() {
  const site = await p.site.findFirst({ where: { code: "PG77" } });
  const wallets = await p.walletAccount.findMany({
    where: { siteId: site.id },
    orderBy: { updatedAt: "desc" },
  });

  const oro = client.createOroplayTransferClient();
  const tok = await oro.createToken();

  console.log("phone".padEnd(24), "wallet".padStart(10), "oroplay".padStart(10), "note");
  console.log("-".repeat(64));

  let totalStranded = 0;
  const strandedUsers = [];
  for (const w of wallets) {
    const u = await p.user.findUnique({
      where: { id: w.userId },
      select: { phone: true, id: true },
    });
    if (!u) continue;
    const playerCode = svc.playerCodeFor(u, "PG77");
    let oroBal = null;
    try {
      const r = await oro.getUserBalance(tok, { username: playerCode });
      const raw = r && (r.balance ?? r.message);
      oroBal = raw === undefined || raw === null ? null : Number(raw);
      if (Number.isNaN(oroBal)) oroBal = null;
    } catch (e) {
      oroBal = null;
    }
    const stranded = typeof oroBal === "number" && oroBal > 0;
    if (stranded) {
      totalStranded += oroBal;
      strandedUsers.push({ phone: u.phone, id: u.id, playerCode, oroBal });
    }
    console.log(
      u.phone.padEnd(24),
      Number(w.balance).toFixed(2).padStart(10),
      (oroBal === null ? "-" : oroBal.toFixed(2)).padStart(10),
      stranded ? "<-- STRANDED" : ""
    );
  }
  console.log("-".repeat(64));
  console.log("TOTAL STRANDED IN OROPLAY:", totalStranded.toFixed(2));
  console.log("STRANDED USERS:", JSON.stringify(strandedUsers, null, 2));
  process.exit(0);
}

main().catch((e) => {
  console.error("ERROR:", e.message);
  process.exit(1);
});
