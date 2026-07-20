"use strict";

/**
 * sync-oroplay-catalog-from-proxy.js
 * ----------------------------------
 * Pulls the real OroPlay game catalog from the local read-only proxy
 * (pg77-oroplay-catalog on http://127.0.0.1:4400) and upserts it into the
 * `games` / `game_providers` tables of PG77-real-core.
 *
 * WHY the proxy: the proxy already holds the OroPlay token + whitelist access.
 * This script never touches money endpoints — catalog (read-only) only.
 *
 * Category fix: the proxy returns every game as "other". We derive the real
 * category from the vendorCode prefix (slot-*, casino-*, etc.) so the member
 * lobby groups games correctly (สล็อต / คาสิโนสด / ยิงปลา / ...).
 *
 * Status preserve: existing games keep their admin-set status (active/disabled)
 * so a re-sync never silently re-enables a game an operator turned off.
 *
 * Usage (on the VPS, inside ~/apps/PG77-real-core):
 *   node scripts/sync-oroplay-catalog-from-proxy.js
 *
 * Optional env:
 *   PROXY_BASE_URL   default http://127.0.0.1:4400
 *   SITE_CODE        default PG77   (X-Site-Code header the proxy requires)
 *   ONLY_VENDORS     comma list to limit vendors, e.g. "slot-pgsoft,slot-pragmatic"
 *   DRY_RUN=1        print what would happen, write nothing
 */

const prisma = require("../src/config/prisma");

const PROXY_BASE_URL = (process.env.PROXY_BASE_URL || "http://127.0.0.1:4400").replace(/\/+$/, "");
const SITE_CODE = (process.env.SITE_CODE || "PG77").trim();
const ONLY_VENDORS = String(process.env.ONLY_VENDORS || "")
  .split(",")
  .map((v) => v.trim())
  .filter(Boolean);
const DRY_RUN = String(process.env.DRY_RUN || "").trim() === "1";

// Map a vendorCode/category text into the app's lobby categories.
function mapCategory(vendorCode, rawCategory, gameName) {
  const v = String(vendorCode || "").toLowerCase();
  const c = String(rawCategory || "").toLowerCase();
  const n = String(gameName || "").toLowerCase();
  const hay = `${v} ${c} ${n}`;

  if (/^slot|slot-|slots?\b/.test(v) || /slot/.test(c)) return "slot";
  if (/^casino|casino-|live/.test(v) || /live|casino|baccarat|roulette|dragon|blackjack|sicbo|dealer/.test(hay)) return "live";
  if (/fish/.test(hay)) return "fishing";
  if (/lotto|lottery|keno|bingo/.test(hay)) return "lotto";
  if (/card|poker|dummy|pokdeng|holdem/.test(hay)) return "card";
  // Vendor prefix fallbacks.
  if (v.startsWith("slot-")) return "slot";
  if (v.startsWith("casino-")) return "live";
  return "slot"; // safest default (most OroPlay vendors are slots)
}

async function fetchCatalog() {
  const url = `${PROXY_BASE_URL}/api/games/catalog`;
  const res = await fetch(url, {
    headers: { Accept: "application/json", "X-Site-Code": SITE_CODE },
  });
  if (!res.ok) {
    throw new Error(`Proxy catalog fetch failed: HTTP ${res.status} from ${url}`);
  }
  const body = await res.json();
  const list = Array.isArray(body) ? body : body && body.data;
  if (!Array.isArray(list) || !list.length) {
    throw new Error("Proxy catalog returned no games.");
  }
  return list;
}

function normalize(game) {
  const vendorCode = String(game.vendorCode || game.vendor_code || "").trim();
  const gameCode = String(game.gameCode || game.game_code || game.code || "").trim();
  const gameName = String(game.gameName || game.game_name || game.name || gameCode).trim();
  const provider = String(game.provider || game.vendorName || vendorCode).trim();
  const thumbnail = String(
    game.thumbnail || game.thumbnailUrl || game.thumbnail_url || game.imageUrl || game.image_url || game.image || game.icon || ""
  ).trim();
  const underMaintenance = game.underMaintenance === true;
  return { vendorCode, gameCode, gameName, provider, thumbnail, underMaintenance };
}

async function main() {
  console.log(`\n=== OroPlay catalog sync (from proxy) ===`);
  console.log(`Proxy:     ${PROXY_BASE_URL}`);
  console.log(`Site code: ${SITE_CODE}`);
  if (ONLY_VENDORS.length) console.log(`Only vendors: ${ONLY_VENDORS.join(", ")}`);
  if (DRY_RUN) console.log(`*** DRY RUN — no DB writes ***`);

  const raw = await fetchCatalog();
  console.log(`Fetched ${raw.length} games from proxy.`);

  // Normalize + filter.
  let games = raw.map(normalize).filter((g) => g.vendorCode && g.gameCode);
  if (ONLY_VENDORS.length) {
    games = games.filter((g) => ONLY_VENDORS.includes(g.vendorCode));
  }
  // Skip vendor "lobby" placeholder entries (gameCode === "lobby").
  games = games.filter((g) => g.gameCode.toLowerCase() !== "lobby");
  console.log(`After filter: ${games.length} real games to sync.`);

  // Category preview.
  const catCount = {};
  for (const g of games) {
    const cat = mapCategory(g.vendorCode, "", g.gameName);
    catCount[cat] = (catCount[cat] || 0) + 1;
  }
  console.log(`Category breakdown:`, catCount);

  if (DRY_RUN) {
    console.log(`\nDRY RUN done. No changes written.`);
    await prisma.$disconnect();
    return;
  }

  let createdProviders = 0;
  let createdGames = 0;
  let updatedGames = 0;
  const providerIdByCode = new Map();

  // Group by vendor to upsert providers once.
  for (const g of games) {
    if (!providerIdByCode.has(g.vendorCode)) {
      const provider = await prisma.gameProvider.upsert({
        where: { code: g.vendorCode },
        update: { name: g.provider || g.vendorCode },
        create: { code: g.vendorCode, name: g.provider || g.vendorCode, status: "active" },
      });
      if (provider.createdAt && provider.updatedAt && +provider.createdAt === +provider.updatedAt) {
        createdProviders += 1;
      }
      providerIdByCode.set(g.vendorCode, provider.id);
    }
    const providerId = providerIdByCode.get(g.vendorCode);
    const category = mapCategory(g.vendorCode, "", g.gameName);
    const status = g.underMaintenance ? "maintenance" : "active";

    const existing = await prisma.game.findUnique({
      where: { providerCode_code: { providerCode: g.vendorCode, code: g.gameCode } },
    });

    if (existing) {
      // Preserve operator status; refresh name + category + thumbnail.
      // Prefer the real proxy thumbnail. Treat the placeholder svg as empty so
      // a real image always overwrites an old game-art.svg placeholder.
      const existingThumb = String(existing.thumbnail || "").includes("game-art.svg")
        ? ""
        : existing.thumbnail || "";
      const nextThumb = g.thumbnail || existingThumb || "";
      await prisma.game.update({
        where: { id: existing.id },
        data: { name: g.gameName, category, providerId, providerCode: g.vendorCode, thumbnail: nextThumb },
      });
      updatedGames += 1;
    } else {
      await prisma.game.create({
        data: {
          providerId,
          providerCode: g.vendorCode,
          code: g.gameCode,
          name: g.gameName,
          category,
          status,
          thumbnail: g.thumbnail || "",
        },
      });
      createdGames += 1;
    }
  }

  const total = await prisma.game.count();
  console.log(`\n=== Sync complete ===`);
  console.log(`Providers created: ${createdProviders} (total providers touched: ${providerIdByCode.size})`);
  console.log(`Games created:     ${createdGames}`);
  console.log(`Games updated:     ${updatedGames}`);
  console.log(`Games in DB now:   ${total}`);

  // Ensure every vendor has an active SiteGameProviderConfig for the site so
  // members can launch games (requireActiveProvider checks this table).
  const site = await prisma.site.findFirst({ where: { code: SITE_CODE } });
  if (site) {
    let cfgCreated = 0;
    let cfgActivated = 0;
    for (const [vendorCode, providerId] of providerIdByCode.entries()) {
      const prov = await prisma.gameProvider.findUnique({ where: { id: providerId } });
      const existing = await prisma.siteGameProviderConfig.findUnique({
        where: { siteId_providerCode: { siteId: site.id, providerCode: vendorCode } },
      });
      if (!existing) {
        await prisma.siteGameProviderConfig.create({
          data: {
            siteId: site.id,
            providerCode: vendorCode,
            displayName: (prov && prov.name) || vendorCode,
            status: "active",
            walletMode: "transfer",
          },
        });
        cfgCreated += 1;
      } else if (existing.status !== "active") {
        await prisma.siteGameProviderConfig.update({
          where: { id: existing.id },
          data: { status: "active" },
        });
        cfgActivated += 1;
      }
    }
    console.log(`Site provider configs: created ${cfgCreated}, reactivated ${cfgActivated} (site ${SITE_CODE}).`);
  } else {
    console.log(`WARN: site ${SITE_CODE} not found; skipped provider config sync.`);
  }

  await prisma.$disconnect();
}

main().catch(async (error) => {
  console.error("SYNC FAILED:", error.message);
  await prisma.$disconnect();
  process.exit(1);
});
