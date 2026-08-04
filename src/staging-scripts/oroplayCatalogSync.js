"use strict";

// oroplayCatalogSync.js
// ---------------------
// One-shot CLI to pull the REAL OroPlay game catalog into the target database
// (the `game_providers` + `games` tables). This is the "Phase B" tool that lets
// v2 serve real game metadata in the lobby while game LAUNCH stays mocked.
//
// WHY A CLI (vs the /admin/games/sync endpoint):
// - The OroPlay API only accepts calls from the whitelisted VPS IP (23.100.88.80).
//   So this must run ON that VPS. From there you can point DATABASE_URL at the
//   staging DB and sync real catalog rows into it in one shot.
//
// SAFETY:
// - READ-ONLY against OroPlay. It only fetches auth/createtoken + vendors/list +
//   games/list. It NEVER calls launch, deposit, withdraw, or any money endpoint.
// - DRY-RUN BY DEFAULT: without `--write` it fetches and reports counts only, and
//   makes NO database writes. Pass `--write` to actually upsert into the DB.
// - Reuses the exact same guarded sync path as the admin endpoint
//   (gameCatalogSync.service -> OroplayCatalogSyncAdapter), so the strict
//   production-read-only configuration guard still applies.
// - Never prints secrets. Client id / DB url are masked.
//
// USAGE (run on the whitelisted VPS, with the full OroPlay read-only env set and
// DATABASE_URL pointing at the DB you want to populate):
//   node src/staging-scripts/oroplayCatalogSync.js            # dry-run (no writes)
//   node src/staging-scripts/oroplayCatalogSync.js --write    # perform the upsert
//   node src/staging-scripts/oroplayCatalogSync.js --json     # machine-readable output
//
// Required env (see .env.example "OroPlay live catalog sync"):
//   OROPLAY_ENABLED=1
//   OROPLAY_MODE=transfer
//   OROPLAY_CATALOG_MODE=production-read-only
//   OROPLAY_PRODUCTION_READ_ONLY=1
//   OROPLAY_PRODUCTION_READ_ONLY_ACK=I_ACKNOWLEDGE_PRODUCTION_CATALOG_READ_ONLY
//   OROPLAY_BASE_URL=https://bs.sxvwlkohlv.com/api/v2
//   OROPLAY_CLIENT_ID=MAHA289
//   OROPLAY_CLIENT_SECRET=<from secret manager / VPS env, never committed>
//   OROPLAY_LAUNCH_ENABLED=0  OROPLAY_GAME_LAUNCH_ENABLED=0  OROPLAY_PUBLIC_LAUNCH_ENABLED=0
//   NODE_ENV=production
//   APP_ENV=production-read-only-catalog
//   DATABASE_URL=<target DB, e.g. staging>

require("dotenv").config();

const OroplayCatalogSyncAdapter = require("../adapters/game/OroplayCatalogSyncAdapter");
const gameCatalogSyncService = require("../services/gameCatalogSync.service");

function hasFlag(name) {
  return process.argv.slice(2).includes(name);
}

function maskClientId(value) {
  const text = String(value || "").trim();
  if (!text) return "(missing)";
  if (text.length <= 4) return "***";
  return `${text.slice(0, 2)}***${text.slice(-2)}`;
}

// Show enough of the DB target to confirm which host/database is being written,
// without leaking the password.
function maskDatabaseUrl(value) {
  const text = String(value || "").trim();
  if (!text) return "(missing)";
  try {
    const url = new URL(text);
    const db = url.pathname.replace(/^\//, "") || "(default)";
    const user = url.username ? `${url.username.slice(0, 2)}***@` : "";
    return `${url.protocol}//${user}${url.hostname}${url.port ? `:${url.port}` : ""}/${db}`;
  } catch (_error) {
    return "(unparseable)";
  }
}

function configState(env = process.env) {
  return {
    OROPLAY_ENABLED: String(env.OROPLAY_ENABLED || "").trim(),
    OROPLAY_MODE: String(env.OROPLAY_MODE || "").trim(),
    OROPLAY_CATALOG_MODE: String(env.OROPLAY_CATALOG_MODE || "").trim(),
    OROPLAY_PRODUCTION_READ_ONLY: String(env.OROPLAY_PRODUCTION_READ_ONLY || "").trim(),
    OROPLAY_PRODUCTION_READ_ONLY_ACK: String(env.OROPLAY_PRODUCTION_READ_ONLY_ACK || "").trim() ? "(set)" : "(missing)",
    OROPLAY_BASE_URL: String(env.OROPLAY_BASE_URL || "").trim(),
    OROPLAY_CLIENT_ID: maskClientId(env.OROPLAY_CLIENT_ID),
    OROPLAY_CLIENT_SECRET: String(env.OROPLAY_CLIENT_SECRET || "").trim() ? "(set)" : "(missing)",
    OROPLAY_GAME_LAUNCH_ENABLED: String(env.OROPLAY_GAME_LAUNCH_ENABLED || "").trim(),
    NODE_ENV: String(env.NODE_ENV || "").trim(),
    APP_ENV: String(env.APP_ENV || "").trim(),
    DATABASE_URL: maskDatabaseUrl(env.DATABASE_URL),
  };
}

// Aggregate the fetched games into a per-vendor / per-category summary for the
// dry-run report so an operator can eyeball what would be written.
function summarize(games) {
  const byVendor = new Map();
  const byCategory = new Map();
  for (const game of games) {
    byVendor.set(game.vendorCode, (byVendor.get(game.vendorCode) || 0) + 1);
    byCategory.set(game.category, (byCategory.get(game.category) || 0) + 1);
  }
  return {
    total: games.length,
    vendors: byVendor.size,
    byVendor: Object.fromEntries([...byVendor.entries()].sort((a, b) => b[1] - a[1])),
    byCategory: Object.fromEntries([...byCategory.entries()].sort((a, b) => b[1] - a[1])),
  };
}

async function main() {
  const write = hasFlag("--write");
  const asJson = hasFlag("--json");
  const result = { mode: write ? "write" : "dry-run", config: configState() };

  if (!asJson) {
    console.log("OroPlay catalog sync");
    console.log("--------------------");
    console.log(`Mode          : ${write ? "WRITE (will upsert into DB)" : "DRY-RUN (no DB writes)"}`);
    console.log(`Target DB     : ${result.config.DATABASE_URL}`);
    console.log(`Runtime       : NODE_ENV=${result.config.NODE_ENV} APP_ENV=${result.config.APP_ENV}`);
    console.log(`Client        : ${result.config.OROPLAY_CLIENT_ID}  secret=${result.config.OROPLAY_CLIENT_SECRET}`);
    console.log("");
  }

  // Fast-fail with a clear reason if the strict read-only config isn't satisfied
  // (e.g. running off the VPS, or the client secret is missing).
  if (!gameCatalogSyncService.isEnabled()) {
    result.ok = false;
    result.enabled = false;
    result.reason =
      "OroPlay catalog sync is disabled. Run this on the whitelisted VPS (IP 23.100.88.80) with the full production read-only env and a valid OROPLAY_CLIENT_SECRET.";
    if (asJson) console.log(JSON.stringify(result, null, 2));
    else console.error(`DISABLED: ${result.reason}`);
    process.exitCode = 1;
    return;
  }

  try {
    if (!write) {
      // Dry-run: fetch only, report counts, do not touch the DB.
      const adapter = new OroplayCatalogSyncAdapter();
      const games = await adapter.fetchAllGames();
      Object.assign(result, { ok: true, enabled: true, wrote: false, ...summarize(games) });
      if (asJson) {
        console.log(JSON.stringify(result, null, 2));
      } else {
        console.log(`Fetched ${result.total} games across ${result.vendors} vendors (NO DB writes).`);
        console.log("By category:", result.byCategory);
        console.log("");
        console.log("Re-run with --write to upsert these into the target DB.");
      }
      return;
    }

    // Write path: reuse the exact guarded upsert used by POST /admin/games/sync.
    const synced = await gameCatalogSyncService.syncFromOroplay();
    Object.assign(result, synced, { wrote: true });
    if (asJson) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      console.log(
        `Sync complete: created=${synced.created} updated=${synced.updated} total=${synced.total} providers=${synced.providers}`
      );
    }
  } catch (error) {
    result.ok = false;
    result.error = error && error.message ? error.message : "Unknown error.";
    result.providerStatus = error && error.providerStatus ? error.providerStatus : undefined;
    if (asJson) console.log(JSON.stringify(result, null, 2));
    else console.error(`FAILED: ${result.error}${result.providerStatus ? ` (provider status ${result.providerStatus})` : ""}`);
    process.exitCode = 1;
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`FAILED: ${error && error.message ? error.message : "Unknown error."}`);
    process.exitCode = 1;
  });
}

module.exports = { configState, maskClientId, maskDatabaseUrl, summarize, main };
