const { PrismaClient } = require("@prisma/client");
const p = new PrismaClient();
(async () => {
  const rows = await p.telegramLinkSession.findMany({
    orderBy: { createdAt: "desc" },
    take: 8,
  });
  console.log("recent TelegramLinkSession rows:", rows.length);
  rows.forEach((r) =>
    console.log(
      r.createdAt.toISOString().slice(11, 19),
      "purpose=" + r.purpose,
      "start=" + String(r.startToken).slice(0, 10),
      "chatId=" + (r.chatId || "-"),
      "codeHash=" + (r.codeHash ? "SET" : "null"),
      "linkedAt=" + (r.linkedAt ? "Y" : "-"),
      "consumedAt=" + (r.consumedAt ? "Y" : "-"),
      "display=" + (r.displayName || "-")
    )
  );
  process.exit(0);
})().catch((e) => { console.error(e.message); process.exit(1); });
