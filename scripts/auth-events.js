const { PrismaClient } = require("@prisma/client");
const p = new PrismaClient();
(async () => {
  const rows = await p.authEventLog.findMany({ orderBy: { createdAt: "desc" }, take: 15 });
  rows.forEach((r) =>
    console.log(
      r.createdAt.toISOString().slice(11, 19),
      String(r.event).padEnd(22),
      String(r.status).padEnd(8),
      "detail=" + (r.detail || "-")
    )
  );
  process.exit(0);
})().catch((e) => { console.error(e.message); process.exit(1); });
