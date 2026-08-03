// Normalize the stored LINE OAuth callbackUrl (authProviderConfig.publicConfigJson)
// from any old staging host (bn9.one / onrender.com) to the canonical production
// domain https://maha1.duckdns.org, preserving the path. LINE's redirect_uri is
// read from this DB value, so a stale host here sends members to the wrong site.
//
// Dry-run by default (prints only). Pass --apply to write the change.
//   node scripts/fix-line-callback-url.js            # preview
//   node scripts/fix-line-callback-url.js --apply    # write
//
// After applying, whitelist the printed URL in the LINE Developers Console
// (LINE Login > Callback URL) or LINE will reject the redirect_uri.
require("dotenv").config();
const { PrismaClient } = require("@prisma/client");

const p = new PrismaClient();
const CANONICAL_ORIGIN = process.env.CANONICAL_SITE_URL || "https://maha1.duckdns.org";
const APPLY = process.argv.includes("--apply");

function canonicalize(url) {
  const raw = String(url || "").trim();
  if (!raw) return raw;
  try {
    const u = new URL(raw);
    if (/(^|\.)bn9\.one$/i.test(u.hostname) || /onrender\.com$/i.test(u.hostname)) {
      const c = new URL(CANONICAL_ORIGIN);
      u.protocol = c.protocol;
      u.host = c.host;
      return u.toString();
    }
  } catch (_e) { /* not a parseable URL; leave untouched */ }
  return raw;
}

async function main() {
  const rows = await p.authProviderConfig.findMany({ where: { provider: "line" } });
  if (!rows.length) {
    console.log("No LINE provider config rows found.");
    return;
  }

  let changed = 0;
  for (const row of rows) {
    const pub = row.publicConfigJson || {};
    const current = pub.callbackUrl || "(empty)";
    const next = canonicalize(pub.callbackUrl);
    const willChange = next && next !== pub.callbackUrl;

    console.log(`\nsiteId=${row.siteId}  status=${row.status}`);
    console.log(`  callbackUrl (now) : ${current}`);
    console.log(`  callbackUrl (new) : ${willChange ? next : "(no change)"}`);

    if (willChange && APPLY) {
      await p.authProviderConfig.update({
        where: { siteId_provider: { siteId: row.siteId, provider: "line" } },
        data: { publicConfigJson: { ...pub, callbackUrl: next } },
      });
      changed += 1;
      console.log("  -> updated in DB");
    }
  }

  console.log("\n=========================================================");
  if (APPLY) {
    console.log(`Applied. ${changed} row(s) updated.`);
  } else {
    console.log("Dry-run only. Re-run with --apply to write these changes.");
  }
  console.log("IMPORTANT: add the final maha1 callbackUrl above to the LINE");
  console.log("Developers Console (LINE Login > Callback URL) allow-list.");
  console.log("=========================================================");
}

main()
  .catch((e) => { console.error("ERROR:", e.message); process.exitCode = 1; })
  .finally(() => p.$disconnect());
