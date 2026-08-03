const { z } = require("zod");
const prisma = require("../config/prisma");
const { success, fail } = require("../utils/response");
const { logAdminAction } = require("../services/adminLog.service");
const gameCatalogSyncService = require("../services/gameCatalogSync.service");

// Admin-facing game catalog management (mock-local-test source of truth).
// This controls what members can see/launch in the lobby by toggling each
// game's status between "active" and "disabled". It performs NO external
// provider calls and does NOT move any credit.

const updateStatusSchema = z.object({
  status: z.enum(["active", "disabled", "maintenance"]),
  reason: z.string().trim().min(1).max(300).optional(),
});

// GET /admin/games  -> list every game in the catalog (all statuses) for admin.
async function list(req, res) {
  const providerFilter = String(req.query.provider || "").trim();
  const categoryFilter = String(req.query.category || "").trim().toLowerCase();

  const where = {};
  // providerCode casing varies (OroPlay "slot-pgsoft" vs legacy "PGSOFT") — match case-insensitively.
  if (providerFilter) where.providerCode = { equals: providerFilter, mode: "insensitive" };
  if (categoryFilter) where.category = categoryFilter;

  const games = await prisma.game.findMany({
    where,
    include: { provider: true },
    orderBy: [{ providerCode: "asc" }, { name: "asc" }],
  });

  const providers = await prisma.gameProvider.findMany({
    orderBy: { code: "asc" },
    select: { code: true, name: true, status: true },
  });

  const summary = {
    total: games.length,
    active: games.filter((game) => game.status === "active").length,
    disabled: games.filter((game) => game.status === "disabled").length,
    maintenance: games.filter((game) => game.status === "maintenance").length,
  };

  return success(res, {
    summary,
    providers,
    games: games.map((game) => ({
      id: game.id,
      providerCode: game.providerCode,
      providerName: (game.provider && game.provider.name) || game.providerCode,
      code: game.code,
      name: game.name,
      category: game.category,
      status: game.status,
      thumbnail: game.thumbnail || "",
      updatedAt: game.updatedAt,
    })),
  });
}

// PUT /admin/games/:id/thumbnail -> set/clear a single game's cover image.
// URL must be a same-origin /uploads/ path (from /admin/uploads/image) or https.
const thumbnailSchema = z.object({
  thumbnail: z.string().trim().max(500),
});
async function updateThumbnail(req, res) {
  const parsed = thumbnailSchema.safeParse(req.body);
  if (!parsed.success) {
    return fail(res, "Invalid thumbnail payload", 422, { issues: parsed.error.issues });
  }
  const url = String(parsed.data.thumbnail || "").trim();
  if (url && !(url.startsWith("/uploads/") || url.startsWith("https://"))) {
    return fail(res, "Thumbnail must be an uploaded image (/uploads/) or an https URL", 422);
  }
  const before = await prisma.game.findUnique({ where: { id: req.params.id }, include: { provider: true } });
  if (!before) return fail(res, "Game not found", 404);

  const after = await prisma.game.update({
    where: { id: before.id },
    data: { thumbnail: url || null },
    include: { provider: true },
  });

  await logAdminAction({
    admin: req.admin,
    action: "game.thumbnail",
    targetType: "game",
    targetId: after.id,
    before: { code: before.code, thumbnail: before.thumbnail || "" },
    after: { code: after.code, thumbnail: after.thumbnail || "" },
    req,
    siteId: req.siteId,
  }).catch(() => {});

  return success(res, {
    id: after.id,
    providerCode: after.providerCode,
    code: after.code,
    name: after.name,
    thumbnail: after.thumbnail || "",
  });
}

// PUT /admin/games/:id/status -> enable/disable a single game.
async function updateStatus(req, res) {
  const parsed = updateStatusSchema.safeParse(req.body);
  if (!parsed.success) {
    return fail(res, "Invalid game status payload", 422, { issues: parsed.error.issues });
  }
  const { status, reason } = parsed.data;

  const before = await prisma.game.findUnique({
    where: { id: req.params.id },
    include: { provider: true },
  });
  if (!before) {
    return fail(res, "Game not found", 404);
  }

  const after = await prisma.game.update({
    where: { id: before.id },
    data: { status },
    include: { provider: true },
  });

  await logAdminAction({
    admin: req.admin,
    action: status === "active" ? "game.enable" : status === "maintenance" ? "game.maintenance" : "game.disable",
    targetType: "game",
    targetId: after.id,
    before: { code: before.code, providerCode: before.providerCode, status: before.status },
    after: { code: after.code, providerCode: after.providerCode, status: after.status, reason: reason || null },
    req,
    siteId: req.siteId,
  });

  return success(res, {
    id: after.id,
    providerCode: after.providerCode,
    providerName: (after.provider && after.provider.name) || after.providerCode,
    code: after.code,
    name: after.name,
    category: after.category,
    status: after.status,
    updatedAt: after.updatedAt,
  });
}

// GET /admin/games/sync/status -> report whether OroPlay live sync is available.
async function syncStatus(_req, res) {
  return success(res, {
    enabled: gameCatalogSyncService.isEnabled(),
    note: gameCatalogSyncService.isEnabled()
      ? "OroPlay catalog sync is enabled for this runtime."
      : "OroPlay catalog sync is disabled. Run on the whitelisted VPS with a configured client secret to enable live sync.",
  });
}

// POST /admin/games/sync -> pull the OroPlay catalog into the DB (read-only fetch).
async function sync(req, res) {
  const result = await gameCatalogSyncService.syncFromOroplay();

  await logAdminAction({
    admin: req.admin,
    action: "game.catalog.sync",
    targetType: "game_catalog",
    targetId: "oroplay",
    after: { enabled: result.enabled, created: result.created, updated: result.updated, total: result.total },
    req,
    siteId: req.siteId,
  });

  if (!result.enabled) {
    return fail(res, result.reason, 409, { enabled: false });
  }
  return success(res, result);
}

module.exports = {
  list,
  updateStatus,
  updateThumbnail,
  syncStatus,
  sync,
};
