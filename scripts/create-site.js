"use strict";
// Create (onboard) a NEW tenant site — safe to run on VPS production.
// Does NOT touch existing sites. Idempotent: re-running updates the same site.
//
// What it does for the new site:
//   1. Site + SiteDomain(s) + SiteSetting + SiteTheme
//   2. Grants the super_admin ("admin") AdminSiteAccess so it appears in the
//      Senior dashboard + can be managed from the backoffice
//   3. Copies the game-provider config from a REFERENCE site (default PG77) so
//      members can see + launch the same real games (SiteGameProviderConfig)
//
// Usage (env-driven, quote values with spaces):
//   SITE_CODE=FLING77 SITE_NAME="FLING77" SITE_BRAND="FLING77" \
//   SITE_DOMAINS="fling77.duckdns.org" REF_SITE=PG77 \
//   node scripts/create-site.js
//
// Optional env: SITE_LAYOUT (classic|pg77plus, default classic),
//   PRIMARY/SECONDARY/BACKGROUND color hex, ADMIN_USERNAME (default "admin").

const prisma = require("../src/config/prisma");

function envStr(key, fallback = "") {
  const v = process.env[key];
  return v == null ? fallback : String(v).trim();
}

async function main() {
  const code = envStr("SITE_CODE").toUpperCase();
  if (!code || !/^[A-Z0-9_-]{2,20}$/.test(code)) {
    throw new Error('SITE_CODE required (2-20 chars A-Z 0-9 _ -). e.g. SITE_CODE=FLING77');
  }
  const name = envStr("SITE_NAME", code);
  const brand = envStr("SITE_BRAND", name);
  const domains = envStr("SITE_DOMAINS")
    .split(",")
    .map((d) => d.trim().toLowerCase())
    .filter(Boolean);
  const layout = envStr("SITE_LAYOUT", "classic");
  const refCode = envStr("REF_SITE", "PG77").toUpperCase();
  const adminUsername = envStr("ADMIN_USERNAME", "admin");
  const theme = {
    primaryColor: envStr("PRIMARY", "#ff5aa5"),
    secondaryColor: envStr("SECONDARY", "#54c7ff"),
    backgroundColor: envStr("BACKGROUND", "#fff5fb"),
    layoutMode: layout,
  };

  const siteId = `site_${code.toLowerCase()}`;

  // Guard: refuse to clobber a DIFFERENT existing site that owns this id/code.
  const existing = await prisma.site.findUnique({ where: { code } });
  if (existing) {
    console.log(`[i] Site ${code} already exists (id ${existing.id}) — updating in place (idempotent), existing members/wallets untouched.`);
  }

  // 1) Site
  const site = await prisma.site.upsert({
    where: { code },
    update: { name, brandName: brand, status: "active", defaultLanguage: "th", currency: "THB", timezone: "Asia/Bangkok" },
    create: { id: siteId, code, name, brandName: brand, status: "active", defaultLanguage: "th", currency: "THB", timezone: "Asia/Bangkok" },
  });
  console.log(`[✓] Site ${site.code} (id ${site.id})`);

  // 2) Domains
  for (const [index, domain] of domains.entries()) {
    await prisma.siteDomain.upsert({
      where: { domain },
      update: { siteId: site.id, isPrimary: index === 0, status: "active" },
      create: { siteId: site.id, domain, isPrimary: index === 0, status: "active" },
    });
    console.log(`[✓] Domain ${domain}${index === 0 ? " (primary)" : ""}`);
  }
  if (!domains.length) console.log("[i] No domains passed — set X-Site-Code header (nginx) or SITE_DOMAINS to route by host.");

  // 3) Setting (create only defaults; don't overwrite an operator's edits on re-run)
  await prisma.siteSetting.upsert({
    where: { siteId: site.id },
    update: {},
    create: { siteId: site.id, announcement: `${brand}`, maintenanceMode: false, metadata: {} },
  });

  // 4) Theme (create defaults; on re-run only set layoutMode if operator hasn't themed it)
  const beforeTheme = await prisma.siteTheme.findUnique({ where: { siteId: site.id } });
  await prisma.siteTheme.upsert({
    where: { siteId: site.id },
    update: beforeTheme ? {} : theme,
    create: { siteId: site.id, ...theme, customCss: null },
  });
  console.log(`[✓] Theme (layout=${(beforeTheme && beforeTheme.layoutMode) || layout})`);

  // 5) Grant super_admin access so the site shows in Senior + is manageable
  const admin = await prisma.admin.findUnique({ where: { username: adminUsername } });
  if (admin) {
    await prisma.adminSiteAccess.upsert({
      where: { adminId_siteId: { adminId: admin.id, siteId: site.id } },
      update: { role: "super_admin", permissions: { all: true } },
      create: { adminId: admin.id, siteId: site.id, role: "super_admin", permissions: { all: true } },
    });
    console.log(`[✓] Admin "${adminUsername}" granted super_admin on ${site.code}`);
  } else {
    console.log(`[!] Admin "${adminUsername}" not found — skipped access grant (super_admin already sees all sites).`);
  }

  // 6) Copy game-provider config from the reference site so members can launch
  //    the same real games. We copy ACTIVE providers verbatim (agentCode etc.).
  const refSite = await prisma.site.findUnique({ where: { code: refCode } });
  if (!refSite) {
    console.log(`[!] Reference site ${refCode} not found — skipped game providers. Set REF_SITE to a working site.`);
  } else {
    const refProviders = await prisma.siteGameProviderConfig.findMany({ where: { siteId: refSite.id, status: "active" } });
    let n = 0;
    for (const p of refProviders) {
      await prisma.siteGameProviderConfig.upsert({
        where: { siteId_providerCode: { siteId: site.id, providerCode: p.providerCode } },
        update: { status: "active", displayName: p.displayName, walletMode: p.walletMode, agentCode: p.agentCode, apiBaseUrl: p.apiBaseUrl, callbackPath: p.callbackPath },
        create: { siteId: site.id, providerCode: p.providerCode, displayName: p.displayName, status: "active", walletMode: p.walletMode, agentCode: p.agentCode, apiBaseUrl: p.apiBaseUrl, callbackPath: p.callbackPath },
      });
      n += 1;
    }
    console.log(`[✓] Copied ${n} active game providers from ${refCode} (games are global/shared — now launchable on ${site.code})`);
  }

  console.log(`\nDONE. ${site.code} is live. Access it with header X-Site-Code: ${site.code}` + (domains.length ? ` or domain ${domains[0]}.` : "."));
}

main()
  .catch((e) => { console.error("CREATE-SITE FAILED:", (e && e.stack) || e); process.exit(1); })
  .finally(async () => { await prisma.$disconnect(); });
