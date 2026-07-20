"use strict";

const prisma = require("../config/prisma");
const OroplayCatalogSyncAdapter = require("../adapters/game/OroplayCatalogSyncAdapter");

// Sync the OroPlay game catalog into the local `games` table.
//
// Behavior:
// - If OroPlay is not enabled/configured, returns a clear "disabled" result so
//   the admin UI can explain that this must run on the whitelisted VPS with a
//   configured client secret. NO fake data is inserted.
// - When enabled, pulls the read-only vendor + game lists and upserts them.
//   Existing games keep their admin-managed status (active/disabled) so a sync
//   never silently re-enables a game an operator turned off. New games default
//   to "active".

function isEnabled(environment = process.env) {
  return OroplayCatalogSyncAdapter.isEnabled(environment);
}

async function syncFromOroplay({ environment = process.env } = {}) {
  if (!isEnabled(environment)) {
    return {
      ok: false,
      enabled: false,
      reason:
        "OroPlay catalog sync is disabled. Enable it only on the whitelisted VPS (IP 23.100.88.80) with OROPLAY_ENABLED=1, transfer mode, production read-only acknowledgement, and a valid client secret.",
      created: 0,
      updated: 0,
      total: 0,
    };
  }

  const adapter = new OroplayCatalogSyncAdapter({ environment });
  const games = await adapter.fetchAllGames();

  let created = 0;
  let updated = 0;
  const seenProviders = new Map();

  for (const game of games) {
    // Ensure the provider exists.
    if (!seenProviders.has(game.vendorCode)) {
      const provider = await prisma.gameProvider.upsert({
        where: { code: game.vendorCode },
        update: { name: game.vendorName || game.vendorCode },
        create: { code: game.vendorCode, name: game.vendorName || game.vendorCode, status: "active" },
      });
      seenProviders.set(game.vendorCode, provider.id);
    }
    const providerId = seenProviders.get(game.vendorCode);

    const existing = await prisma.game.findUnique({
      where: { providerCode_code: { providerCode: game.vendorCode, code: game.gameCode } },
    });

    if (existing) {
      // Preserve operator-managed status; only refresh descriptive fields.
      await prisma.game.update({
        where: { id: existing.id },
        data: { name: game.gameName, category: game.category, providerId },
      });
      updated += 1;
    } else {
      await prisma.game.create({
        data: {
          providerId,
          providerCode: game.vendorCode,
          code: game.gameCode,
          name: game.gameName,
          category: game.category,
          status: game.underMaintenance ? "maintenance" : "active",
        },
      });
      created += 1;
    }
  }

  return {
    ok: true,
    enabled: true,
    created,
    updated,
    total: games.length,
    providers: seenProviders.size,
  };
}

module.exports = { isEnabled, syncFromOroplay };
