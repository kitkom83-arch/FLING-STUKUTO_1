const { z } = require("zod");
const prisma = require("../config/prisma");
const { success } = require("../utils/response");
const MockGameProviderAdapter = require("../adapters/game/MockGameProviderAdapter");
const OroplayTestGameProviderAdapter = require("../adapters/game/OroplayTestGameProviderAdapter");
const OroplayProductionReadOnlyCatalogAdapter = require("../adapters/game/OroplayProductionReadOnlyCatalogAdapter");
const OroplayControlledLaunchCheckAdapter = require("../adapters/game/OroplayControlledLaunchCheckAdapter");
const oroplayLiveGame = require("../services/oroplayLiveGame.service");
const oroplayAdmin = require("../services/oroplayAdmin.service");
const codeCenter = require("../services/codeCenter.service");
const { deriveCategory } = require("../utils/gameCategory");

const adapter = new MockGameProviderAdapter();
let productionReadOnlyAdapter = null;

function usingOroplayTest() {
  return String(process.env.OROPLAY_ENABLED || "").trim() === "1" && String(process.env.OROPLAY_MODE || "").trim().toLowerCase() === "transfer";
}

function usingProductionReadOnlyCatalog() {
  return OroplayProductionReadOnlyCatalogAdapter.isProductionReadOnlyRequested();
}

// The production read-only catalog is only usable on the whitelisted VPS where the
// full OroPlay configuration is present. When the mode is requested but not fully
// configured (e.g. OROPLAY_ENABLED=0 in local/dev), fall back to the DB catalog
// instead of surfacing a 503 that would break the member lobby.
function productionReadOnlyCatalogReady() {
  try {
    OroplayProductionReadOnlyCatalogAdapter.assertProductionReadOnlyConfiguration();
    return true;
  } catch (_error) {
    return false;
  }
}

function memberGameAdapter() {
  if (usingProductionReadOnlyCatalog()) return productionReadOnlyAdapter || (productionReadOnlyAdapter = new OroplayProductionReadOnlyCatalogAdapter());
  return usingOroplayTest() ? new OroplayTestGameProviderAdapter() : adapter;
}

const publicLaunchSchema = z.object({
  vendorCode: z.string().min(1),
  gameCode: z.string().min(1),
  language: z.enum(["th", "en"]).default("th"),
});

const launchSchema = z.object({
  provider: z.string().default("PG"),
  game_code: z.string().min(1),
});

const transferSchema = z.object({
  provider: z.string().default("PG"),
  amount: z.union([z.string(), z.number()]),
});

const playMockSchema = z.object({
  provider: z.string().default("PG"),
  game_code: z.string().min(1, "กรุณาเลือกเกม"),
  bet_amount: z.union([z.string(), z.number()]),
});

async function providers(req, res) {
  const baseProviders = Object.fromEntries(adapter.listProviders().map((provider) => [provider.code, provider]));
  const configs = await prisma.siteGameProviderConfig.findMany({
    where: { siteId: req.siteId, status: "active" },
    orderBy: { providerCode: "asc" },
  });
  return success(
    res,
    configs.map((config) => ({
      code: config.providerCode,
      name: config.displayName || (baseProviders[config.providerCode] && baseProviders[config.providerCode].name),
      status: config.status,
      agentCode: config.agentCode,
      walletMode: config.walletMode,
    }))
  );
}

async function games(req, res) {
  await requireActiveProvider(req.siteId, req.params.provider);
  return success(res, adapter.listGames(req.params.provider));
}

function safeCatalogGame(game, badges, covers, logos) {
  const vc = game.vendorCode || game.provider;
  const badge = (badges && vc && badges[vc]) ? badges[vc] : "";
  // Admin-uploaded provider cover: used as a FALLBACK (via vendorCover) when the
  // real game art is missing/broken — keeps the real art first, cover as backup.
  const cover = (covers && vc && covers[vc]) ? covers[vc] : "";
  const logo = (logos && vc && logos[vc]) ? logos[vc] : "";
  // "__all__" logo = the image for the lobby "ทั้งหมด" chip (same for every game).
  const allLogo = (logos && logos.__all__) ? logos.__all__ : "";
  const gameThumb = game.thumbnail && !String(game.thumbnail).includes("game-art.svg") ? game.thumbnail : "";
  return {
    vendorCode: game.vendorCode,
    gameCode: game.gameCode || game.code,
    gameName: game.gameName || game.name,
    provider: game.provider || game.vendorCode,
    // Prefer the real game art; if none, use the admin cover right away.
    thumbnail: gameThumb || cover || "",
    vendorCover: cover, // fallback used by the member card when the art fails to load
    vendorLogo: logo, // provider logo shown on the lobby vendor rail
    allLogo, // logo for the "ทั้งหมด" chip (carried on every game)
    category: game.category || "other",
    isNew: Boolean(game.isNew),
    underMaintenance: Boolean(game.underMaintenance || game.launchable === false),
    badge, // "hit" | "new" | "event" | "" (admin per-vendor badge)
    catalogMode: game.catalogMode || "mock-local-test",
  };
}

const DEFAULT_GAME_THUMBNAIL = "/oroplay-demo/game-art.svg";

// Read the active game catalog directly from the database (mock-local-test source).
// Only games with status "active" are returned so the admin enable/disable toggle
// controls what members can see in the lobby.
async function listDbCatalog() {
  const games = await prisma.game.findMany({
    where: { status: "active" },
    include: { provider: true },
    orderBy: [{ providerCode: "asc" }, { name: "asc" }],
  });
  return games.map((game) => ({
    vendorCode: game.providerCode,
    gameCode: game.code,
    gameName: game.name,
    provider: (game.provider && game.provider.name) || game.providerCode,
    thumbnail: game.thumbnail || DEFAULT_GAME_THUMBNAIL,
    category: deriveCategory(game.providerCode, game.category, game.name),
    isNew: false,
    underMaintenance: game.status === "maintenance",
    catalogMode: "mock-local-test",
  }));
}

async function catalog(req, res) {
  // Vendors turned OFF by the admin (OroPlay settings) must not appear in the
  // member lobby. disabledVendors is a list of vendorCodes.
  let disabled = [];
  let badges = {};
  let covers = {};
  let logos = {};
  try {
    if (req && req.siteId) {
      const cfg = await oroplayAdmin.getVendorSettings(req.siteId);
      disabled = (cfg && cfg.disabledVendors) || [];
      badges = (cfg && cfg.vendorBadges) || {};
      covers = (cfg && cfg.vendorCovers) || {};
      logos = (cfg && cfg.vendorLogos) || {};
    }
  } catch (_e) { disabled = []; badges = {}; covers = {}; logos = {}; }
  const isOff = (g) => disabled.length && disabled.indexOf(g.vendorCode || g.provider) >= 0;

  // Production read-only catalog mode uses its dedicated adapter, but only when the
  // full production configuration is actually present. Otherwise fall back to the DB
  // catalog below so the member lobby keeps working instead of returning a 503.
  if (usingProductionReadOnlyCatalog() && productionReadOnlyCatalogReady()) {
    const games = await memberGameAdapter().listCatalog();
    return success(res, games.filter((g) => !isOff(g)).map((g) => safeCatalogGame(g, badges, covers, logos)));
  }
  // Everywhere else (including live transfer mode) the catalog source of truth
  // is the DB, which already holds the synced OroPlay games. This keeps the full
  // 3000+ game catalog visible even when OROPLAY_ENABLED=1 for live launches.
  const games = await listDbCatalog();
  return success(res, games.filter((g) => !isOff(g)).map((g) => safeCatalogGame(g, badges, covers, logos)));
}

function controlledLaunchLoopbackOnly(req, _res, next) {
  const addresses = [req.ip, req.socket && req.socket.remoteAddress]
    .filter(Boolean)
    .map((value) => String(value).toLowerCase());
  if (addresses.some((value) => value === "127.0.0.1" || value === "::1" || value === "::ffff:127.0.0.1")) {
    return next();
  }
  const error = new Error("Controlled launch check is available only through loopback");
  error.statusCode = 403;
  return next(error);
}

function requireControlledLaunchSite(req) {
  if (String(req.get("X-Site-Code") || "").trim().toUpperCase() !== "PG77") {
    const error = new Error("Site not found");
    error.statusCode = 404;
    throw error;
  }
}

function controlledLaunchStatus(req, res) {
  requireControlledLaunchSite(req);
  return success(res, OroplayControlledLaunchCheckAdapter.status());
}

async function controlledLaunch(req, res) {
  requireControlledLaunchSite(req);
  return success(res, await OroplayControlledLaunchCheckAdapter.launchOnce());
}
async function launch(req, res) {
  const data = publicLaunchSchema.parse(req.body);

  // Seeded placeholder rooms ("<vendor>-lobby": Evolution/Sexy/Sportsbook) have NO
  // real launch URL yet (waiting on OroPlay creds) -> friendly 409 COMING SOON.
  // NOTE: a BARE "lobby" gameCode is DIFFERENT — the live-casino vendors
  // (SA/Dream/Micro/PlayAce/Poker) DO launch via gameCode="lobby" (verified live:
  // OroPlay returns a real SA/Dream entry URL), so it must fall through to the
  // real launch path below, NOT be blocked here.
  const gc = String(data.gameCode || "");
  if (/-lobby$/.test(gc)) {
    const error = new Error("เกมนี้กำลังเปิดให้บริการเร็ว ๆ นี้ ขออภัยในความไม่สะดวก");
    error.statusCode = 409;
    throw error;
  }

  // --- REAL OroPlay launch (transfer wallet -> OroPlay -> real game URL) ---
  if (oroplayLiveGame.liveLaunchEnabled()) {
    await requireActiveProvider(req.siteId, data.vendorCode);
    // Confirm the game exists in the DB catalog.
    const dbGame = await prisma.game.findUnique({
      where: { providerCode_code: { providerCode: data.vendorCode, code: data.gameCode } },
    });
    if (!dbGame) {
      const error = new Error("Game is not available");
      error.statusCode = 404;
      throw error;
    }
    if (dbGame.status === "maintenance") {
      const error = new Error("Game is temporarily under maintenance");
      error.statusCode = 409;
      throw error;
    }
    // Enforce free-credit game lock: if the member holds an active free credit
    // that restricts which games it may be played on, block launching a game
    // outside that allow-list.
    await codeCenter.assertGameLaunchAllowed({
      siteId: req.siteId,
      userId: req.user && req.user.id,
      game: { id: dbGame.id, category: dbGame.category, providerCode: dbGame.providerCode },
    });
    const result = await oroplayLiveGame.launchLiveGame({
      user: req.user,
      siteId: req.siteId,
      siteCode: req.siteCode,
      vendorCode: data.vendorCode,
      gameCode: dbGame.code,
      gameName: dbGame.name,
      language: data.language,
    });
    return success(res, {
      launchUrl: result.launchUrl,
      openMode: "new-tab",
      live: true,
      transferred: result.transferred,
    });
  }

  // --- Mock / read-only paths below ---
  if (usingProductionReadOnlyCatalog()) {
    const error = new Error("Game launch is disabled in production read-only catalog mode");
    error.statusCode = 403;
    throw error;
  }
  const gameAdapter = memberGameAdapter();

  if (!usingOroplayTest()) {
    // Local/mock mode: the DB is the source of truth (admin-managed). Look the
    // game up directly so an admin-set "maintenance" status returns 409 instead
    // of a misleading 404 (listDbCatalog only returns active games).
    const dbGame = await prisma.game.findUnique({
      where: { providerCode_code: { providerCode: data.vendorCode, code: data.gameCode } },
    });
    if (!dbGame) {
      const error = new Error("Game is not available");
      error.statusCode = 404;
      throw error;
    }
    if (dbGame.status === "maintenance") {
      const error = new Error("Game is temporarily under maintenance");
      error.statusCode = 409;
      throw error;
    }
    if (dbGame.status !== "active") {
      const error = new Error("Game is not available");
      error.statusCode = 404;
      throw error;
    }
    await requireActiveProvider(req.siteId, data.vendorCode);
    const launched = await gameAdapter.launchGame(req.user, dbGame.code, data.vendorCode, req.siteId);
    return success(res, { launchUrl: launched.launch_url, openMode: "same-tab" });
  }

  // OroPlay sandbox/test: the adapter catalog carries the maintenance flags.
  const catalogSource = await gameAdapter.listCatalog();
  const game = catalogSource.find(
    (item) =>
      item.vendorCode === data.vendorCode &&
      (item.gameCode || item.code) === data.gameCode
  );
  if (!game) {
    const error = new Error("Game is not available");
    error.statusCode = 404;
    throw error;
  }
  if (game.underMaintenance || game.launchable === false) {
    const error = new Error("Game is temporarily under maintenance");
    error.statusCode = 409;
    throw error;
  }
  // Enforce free-credit game lock (same as the live path). The catalog item may
  // not carry id/category, so fall back to the DB game row when needed.
  {
    let lockGame = {
      id: game.id,
      category: game.category,
      providerCode: game.providerCode || game.vendorCode || data.vendorCode,
    };
    if (!lockGame.category || !lockGame.id) {
      const dbGame = await prisma.game.findUnique({
        where: { providerCode_code: { providerCode: data.vendorCode, code: data.gameCode } },
      }).catch(() => null);
      if (dbGame) {
        lockGame = { id: dbGame.id, category: dbGame.category, providerCode: dbGame.providerCode };
      }
    }
    await codeCenter.assertGameLaunchAllowed({
      siteId: req.siteId,
      userId: req.user && req.user.id,
      game: lockGame,
    });
  }
  if (!usingOroplayTest()) await requireActiveProvider(req.siteId, data.vendorCode);
  const launched = await gameAdapter.launchGame(req.user, game.gameCode || game.code, data.vendorCode, req.siteId);
  return success(res, { launchUrl: launched.launch_url, openMode: "same-tab" });
}

async function launchMock(req, res) {
  const data = launchSchema.parse(req.body);
  await requireActiveProvider(req.siteId, data.provider);
  return success(res, await adapter.launchGame(req.user, data.game_code, data.provider, req.siteId));
}

async function balanceMock(req, res) {
  const provider = String(req.query.provider || "PG").trim() || "PG";
  await requireActiveProvider(req.siteId, provider);
  return success(res, await adapter.getBalance(req.user, provider, req.siteId));
}

async function transferInMock(req, res) {
  const data = transferSchema.parse(req.body);
  await requireActiveProvider(req.siteId, data.provider);
  return success(res, await adapter.transferIn(req.user, data.amount, data.provider, req.siteId));
}

async function transferOutMock(req, res) {
  const data = transferSchema.parse(req.body);
  await requireActiveProvider(req.siteId, data.provider);
  return success(res, await adapter.transferOut(req.user, data.amount, data.provider, req.siteId));
}

async function settleLive(req, res) {
  if (!oroplayLiveGame.liveLaunchEnabled()) {
    // Nothing to settle in mock mode; return zero so the client can proceed.
    return success(res, { returned: "0.00", live: false });
  }
  try {
    const result = await oroplayLiveGame.settleLiveGame({
      user: req.user,
      siteId: req.siteId,
      siteCode: req.siteCode,
    });
    return success(res, { ...result, live: true });
  } catch (error) {
    // Money-critical endpoint: never surface a raw 500 that could hide a
    // partial state. Log the real cause and return a soft, retryable result so
    // the seamless auto-settle keeps working and the member can retry.
    // The credit itself is never lost — it stays in OroPlay until a later
    // settle succeeds (settleLiveGame only credits what actually left OroPlay).
    // eslint-disable-next-line no-console
    console.error("[settleLive] settle failed:", error && (error.stack || error.message));
    return success(res, {
      returned: "0.00",
      live: true,
      pending: true,
      message: error && error.message ? error.message : "settle retry",
    });
  }
}

async function playMockRound(req, res) {
  const data = playMockSchema.parse(req.body);
  await requireActiveProvider(req.siteId, data.provider);
  // Resolve the game from the DB catalog (real OroPlay games + local mock games),
  // not the small hard-coded mock provider list.
  const game = await prisma.game.findUnique({
    where: { providerCode_code: { providerCode: data.provider, code: data.game_code } },
  });
  if (!game) {
    const error = new Error("Game is not available");
    error.statusCode = 404;
    throw error;
  }
  if (game.status === "maintenance") {
    const error = new Error("Game is temporarily under maintenance");
    error.statusCode = 409;
    throw error;
  }
  return success(res, await adapter.playRound(req.user, game.code, data.bet_amount, data.provider, req.siteId));
}

async function betHistoryMock(req, res) {
  return success(
    res,
    await adapter.getBetHistory(req.user, req.siteId, {
      from: req.query.from,
      to: req.query.to,
    })
  );
}

async function requireActiveProvider(siteId, providerCode) {
  const config = await prisma.siteGameProviderConfig.findUnique({
    where: { siteId_providerCode: { siteId, providerCode } },
  });
  if (!config || config.status !== "active") {
    const error = new Error("Game provider is not active for this site");
    error.statusCode = 403;
    throw error;
  }
  return config;
}

module.exports = {
  providers,
  games,
  catalog,
  controlledLaunchLoopbackOnly,
  controlledLaunchStatus,
  controlledLaunch,
  launch,
  settleLive,
  launchMock,
  balanceMock,
  transferInMock,
  transferOutMock,
  playMockRound,
  betHistoryMock,
  usingProductionReadOnlyCatalog,
};
