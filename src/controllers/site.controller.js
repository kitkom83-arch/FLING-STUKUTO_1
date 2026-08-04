const jwt = require("jsonwebtoken");
const prisma = require("../config/prisma");
const env = require("../config/env");
const { success } = require("../utils/response");
const activityConfig = require("../services/activityConfig.service");
const authProviderService = require("../services/authProvider.service");
const articleService = require("../services/article.service");
const promptpayService = require("../services/promptpayDeposit.service");
const { deriveCategory, providerPrefixesForCategory } = require("../utils/gameCategory");

// How many games each featured section aims to show. Matches the member home
// grid (.slice(0, 12)). Sections the admin has not fully curated are topped up
// automatically from their lobbyCategory so the lobby never shows "0 เกม".
const FEATURED_SECTION_TARGET = 12;

// Pull active games whose providerCode matches a lobbyCategory's vendor prefixes,
// skipping any (providerCode::code) already present, and shape them like the
// curated picks. Used to auto-fill sparse/empty featured sections.
async function autoFillCategoryGames(lobbyCategory, excludeKeys, limit) {
  const target = String(lobbyCategory || "").trim().toLowerCase();
  if (!target || limit <= 0) return [];

  const seen = new Set(excludeKeys);
  const out = [];
  const pushGame = (g) => {
    const key = `${g.providerCode}::${g.code}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({
      vendorCode: g.providerCode,
      gameCode: g.code,
      gameName: g.name,
      provider: (g.provider && g.provider.name) || g.providerCode,
      category: deriveCategory(g.providerCode, g.category, g.name),
      thumbnail: g.thumbnail || "",
    });
  };

  // Fast path: production vendorCodes are clean prefixes (slot-*, casino-*, ...)
  // so an indexed startsWith query pulls the right games cheaply.
  const prefixes = providerPrefixesForCategory(target);
  if (prefixes.length) {
    const games = await prisma.game.findMany({
      where: {
        status: "active",
        OR: prefixes.map((p) => ({ providerCode: { startsWith: p } })),
      },
      include: { provider: true },
      orderBy: [{ providerCode: "asc" }, { name: "asc" }],
      take: Math.max(limit * 4, limit),
    });
    for (const g of games) {
      if (out.length >= limit) break;
      pushGame(g);
    }
  }

  // Fallback: for data whose providerCodes are not prefixed, classify via
  // deriveCategory over a bounded pool of active games. Rarely needed in prod.
  if (out.length < limit) {
    const games = await prisma.game.findMany({
      where: { status: "active" },
      include: { provider: true },
      orderBy: [{ providerCode: "asc" }, { name: "asc" }],
      take: 500,
    });
    for (const g of games) {
      if (out.length >= limit) break;
      if (deriveCategory(g.providerCode, g.category, g.name) === target) pushGame(g);
    }
  }

  return out;
}

// Only allow http/https URLs to prevent javascript: and data: injection.
function safeUrl(value) {
  const raw = String(value || "").trim();
  if (/^https?:\/\//i.test(raw)) return raw;
  return "";
}

// Image URL: allow http(s) OR site-relative paths (/assets/...), but block
// javascript:/data: schemes.
function safeImg(value) {
  const raw = String(value || "").trim();
  if (/^https?:\/\//i.test(raw)) return raw;
  if (/^\/[^/]/.test(raw)) return raw; // relative like /assets/x.png
  return "";
}

// Public help/contact links (member footer). Admin-configurable. Embed html is
// only passed through for the "embed" type; the frontend renders it inside a
// sandboxed container.
async function helpLinks(req, res) {
  const cfg = await activityConfig.get(req.siteId, "help_links");
  const value = cfg && cfg.value ? cfg.value : {};
  const items = Array.isArray(value.items) ? value.items : [];
  return success(res, {
    enabled: cfg.enabled !== false,
    name: value.name || "เมนูช่วยเหลือ",
    items: items.map((it) => ({
      id: it.id,
      label: String(it.label || ""),
      type: ["link", "embed", "image", "text", "modal"].includes(it.type) ? it.type : "text",
      url: it.type === "link" || it.type === "image" ? safeUrl(it.url) : "",
      text: it.type === "text" ? String(it.text || "") : "",
      html: it.type === "embed" ? String(it.html || "") : "",
    })),
  });
}

// Public site-wide alerts / announcements (member home banner). Returns only
// enabled items that are within their display window (empty window = always).
async function webAlerts(req, res) {
  const cfg = await activityConfig.get(req.siteId, "web_alerts");
  const value = cfg && cfg.value ? cfg.value : {};
  const items = Array.isArray(value.items) ? value.items : [];
  const now = Date.now();
  const inWindow = (it) => {
    const s = it.startAt ? Date.parse(it.startAt) : NaN;
    const e = it.endAt ? Date.parse(it.endAt) : NaN;
    if (!isNaN(s) && now < s) return false;
    if (!isNaN(e) && now > e) return false;
    return true;
  };
  return success(res, {
    enabled: cfg.enabled !== false,
    name: value.name || "แจ้งเตือนหน้าเว็บ",
    items: items
      .filter((it) => it && it.enabled !== false && inWindow(it))
      .map((it) => ({
        id: it.id,
        title: String(it.title || ""),
        detail: String(it.detail || ""),
        url: safeUrl(it.url),
        image: safeImg(it.image),
        // เมนูด่วน: when true, the member site pops this alert full-screen on
        // load (takeover). takeoverFreq controls how often: always|daily|once.
        quickTakeover: !!it.quickTakeover,
        takeoverFreq: (it.takeoverFreq === "daily" || it.takeoverFreq === "once") ? it.takeoverFreq : "always",
      })),
  });
}

// Public featured game sections for the member home page. Admin picks games
// (vendorCode + gameCode); we join with the DB catalog to return name/thumbnail
// so the member home can render real game cards without extra lookups.
async function featuredSections(req, res) {
  const cfg = await activityConfig.get(req.siteId, "featured_sections");
  const value = cfg && cfg.value ? cfg.value : {};
  const sections = Array.isArray(value.sections) ? value.sections : [];

  // Collect all (providerCode, code) pairs referenced across sections.
  const wanted = [];
  for (const s of sections) {
    for (const g of Array.isArray(s.games) ? s.games : []) {
      const vc = String(g.vendorCode || g.providerCode || "").trim();
      const gc = String(g.gameCode || g.code || "").trim();
      if (vc && gc) wanted.push({ providerCode: vc, code: gc });
    }
  }

  // Load matching games in one query, keyed for quick lookup.
  const games = wanted.length
    ? await prisma.game.findMany({
        where: { OR: wanted.map((w) => ({ providerCode: w.providerCode, code: w.code })) },
        include: { provider: true },
      })
    : [];
  const byKey = new Map(games.map((g) => [`${g.providerCode}::${g.code}`, g]));

  const enabledSections = sections
    .filter((s) => s.enabled !== false)
    .sort((a, b) => (a.order || 0) - (b.order || 0));

  const out = [];
  for (const s of enabledSections) {
    const resolved = (Array.isArray(s.games) ? s.games : [])
      .map((g) => {
        const vc = String(g.vendorCode || g.providerCode || "").trim();
        const gc = String(g.gameCode || g.code || "").trim();
        const dbGame = byKey.get(`${vc}::${gc}`);
        if (!dbGame || dbGame.status !== "active") return null;
        return {
          vendorCode: dbGame.providerCode,
          gameCode: dbGame.code,
          gameName: dbGame.name,
          provider: (dbGame.provider && dbGame.provider.name) || dbGame.providerCode,
          category: deriveCategory(dbGame.providerCode, dbGame.category, dbGame.name),
          thumbnail: dbGame.thumbnail || "",
        };
      })
      .filter(Boolean);

    const lobbyCategory = String(s.lobbyCategory || "").trim();

    // Auto-fill sparse sections from their lobbyCategory so the member home
    // never shows "0 เกม" for a category that actually has games in the DB.
    if (lobbyCategory && resolved.length < FEATURED_SECTION_TARGET) {
      const excludeKeys = new Set(resolved.map((g) => `${g.vendorCode}::${g.gameCode}`));
      const filler = await autoFillCategoryGames(
        lobbyCategory,
        excludeKeys,
        FEATURED_SECTION_TARGET - resolved.length
      );
      resolved.push(...filler);
    }

    out.push({
      id: s.id,
      name: s.name,
      icon: s.icon || "🎮",
      lobbyCategory,
      games: resolved,
    });
  }

  // Keep a section if it has games to show OR it has a lobby target so the
  // member home can still render its "NEXT »" card into the full lobby.
  const filtered = out.filter((s) => s.games.length > 0 || s.lobbyCategory);

  return success(res, { enabled: cfg.enabled !== false, sections: filtered });
}

function publicProvider(config) {
  return {
    providerCode: config.providerCode,
    displayName: config.displayName,
    status: config.status,
    agentCode: config.agentCode,
    walletMode: config.walletMode,
  };
}

async function config(req, res) {
  const site = await prisma.site.findUnique({
    where: { id: req.siteId },
    include: {
      setting: true,
      theme: true,
      gameProviderConfigs: {
        where: { status: "active" },
        orderBy: { providerCode: "asc" },
      },
    },
  });

  // Admin-editable branding lives in SiteSetting.metadata (siteName override,
  // download links) and SiteTheme.customCss (extra color palette). Surface a
  // sanitized subset publicly so the member portal can brand itself.
  const meta = (site.setting && site.setting.metadata && typeof site.setting.metadata === "object") ? site.setting.metadata : {};
  const download = (meta.download && typeof meta.download === "object") ? meta.download : {};
  const extraColors = (site.theme && site.theme.customCss && typeof site.theme.customCss === "object") ? site.theme.customCss : {};
  // Admin-managed home banners (metadata.banners) and SEO (metadata.seo).
  const banners = (Array.isArray(meta.banners) ? meta.banners : [])
    .filter((b) => b && b.enabled !== false && (b.title || b.imageUrl || b.imageUrlMobile))
    .map((b) => ({
      id: b.id,
      title: String(b.title || ""),
      text: String(b.text || ""),
      imageUrl: safeImg(b.imageUrl),
      imageUrlMobile: safeImg(b.imageUrlMobile),
      linkUrl: safeUrl(b.linkUrl),
    }));
  const seo = (meta.seo && typeof meta.seo === "object") ? {
    title: String(meta.seo.title || ""),
    description: String(meta.seo.description || ""),
    keywords: String(meta.seo.keywords || ""),
  } : { title: "", description: "", keywords: "" };
  // Admin-managed quick menus (metadata.menus) shown on the member home page.
  const menus = (Array.isArray(meta.menus) ? meta.menus : [])
    .filter((m) => m && m.enabled !== false && m.name)
    .map((m) => ({
      id: m.id,
      name: String(m.name || ""),
      imageUrl: safeImg(m.imageUrl),
      linkUrl: safeUrl(m.linkUrl),
      detail: String(m.detail || ""),
    }));
  // Admin-managed background music playlist (metadata.music). First enabled
  // track is what the member portal auto-plays.
  const music = (Array.isArray(meta.music) ? meta.music : [])
    .filter((s) => s && s.enabled !== false && (s.youtubeId || s.youtubeUrl))
    .map((s) => ({
      id: s.id,
      name: String(s.name || ""),
      youtubeId: String(s.youtubeId || ""),
      youtubeUrl: safeUrl(s.youtubeUrl),
      startTime: Number(s.startTime) || 0,
    }));

  // Per-site feature flags (default all-on). Best-effort: a config error must
  // not break /site/config, so fall back to an empty object (front treats
  // missing as enabled).
  let featureFlags = {};
  try {
    const ff = await activityConfig.get(req.siteId, "feature_flags");
    featureFlags = (ff && ff.value && ff.value.flags) || {};
  } catch (_e) { featureFlags = {}; }

  return success(res, {
    site: {
      code: site.code,
      name: site.name,
      brandName: site.brandName,
      siteName: (meta.siteName && String(meta.siteName)) || site.brandName || site.name,
      currency: site.currency,
      language: site.defaultLanguage,
    },
    theme: {
      logoUrl: site.theme && site.theme.logoUrl,
      faviconUrl: site.theme && site.theme.faviconUrl,
      primaryColor: site.theme && site.theme.primaryColor,
      secondaryColor: site.theme && site.theme.secondaryColor,
      backgroundColor: site.theme && site.theme.backgroundColor,
      layoutMode: site.theme && site.theme.layoutMode,
      colors: extraColors,
    },
    contact: {
      lineUrl: site.setting && site.setting.lineUrl,
      telegramUrl: site.setting && site.setting.telegramUrl,
      customerServiceUrl: site.setting && site.setting.customerServiceUrl,
    },
    announcement: (site.setting && site.setting.announcement) || "",
    downloads: {
      ios: safeUrl(download.ios),
      android: safeUrl(download.android),
    },
    banners,
    seo,
    menus,
    music,
    features: {
      maintenanceMode: Boolean(site.setting && site.setting.maintenanceMode),
      // Per-site feature flags so the member frontend can hide disabled features.
      flags: featureFlags,
    },
    system: (function () {
      const sys = (meta.system && typeof meta.system === "object") ? meta.system : {};
      const num = (v) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : 0; };
      return {
        minDeposit: num(sys.minDeposit),
        maxDeposit: num(sys.maxDeposit),
        minWithdraw: num(sys.minWithdraw),
        maxWithdraw: num(sys.maxWithdraw),
        withdrawPerDay: num(sys.withdrawPerDay),
        openTime: String(sys.openTime || ""),
        csNote: String(sys.csNote || ""),
        maintenanceMessage: String(sys.maintenanceMessage || ""),
        maintenanceImage: safeImg(sys.maintenanceImage) || "",
      };
    })(),
    providers: site.gameProviderConfigs.map(publicProvider),
  });
}

// Public progressive-profiling gates. Tells the member frontend which features
// require a completed profile (phone + bank) before use. Admin-editable.
// Public deposit config: tells the member frontend whether slip auto-verify is
// active (so the slip form can auto-credit instead of waiting for admin).
async function depositConfig(req, res) {
  let slipAuto = false;
  for (const provider of ["easyslip", "slipok"]) {
    try {
      if (await authProviderService.isActive(req.siteId, provider)) { slipAuto = true; break; }
    } catch (_e) { /* not configured */ }
  }
  let truemoney = false;
  let truemoneyMobile = null;
  try {
    if (await authProviderService.isActive(req.siteId, "truemoney")) {
      truemoney = true;
      const cfg = await authProviderService.getConfig(req.siteId, "truemoney");
      truemoneyMobile = (cfg.publicConfig && cfg.publicConfig.mobile) || null;
    }
  } catch (_e) { /* not configured */ }
  // TrueMoney Webhook API (real-time incoming transfers).
  let truemoneyWebhook = false;
  let truemoneyWebhookMobile = null;
  try {
    if (await authProviderService.isActive(req.siteId, "truemoney_webhook")) {
      truemoneyWebhook = true;
      const cfg = await authProviderService.getConfig(req.siteId, "truemoney_webhook");
      truemoneyWebhookMobile = (cfg.publicConfig && cfg.publicConfig.mobile) || null;
    }
  } catch (_e) { /* not configured */ }
  // Omise PromptPay QR gateway.
  let omise = false;
  let omisePublicKey = null;
  try {
    if (await authProviderService.isActive(req.siteId, "omise")) {
      omise = true;
      const cfg = await authProviderService.getConfig(req.siteId, "omise");
      omisePublicKey = (cfg.publicConfig && cfg.publicConfig.publicKey) || null;
    }
  } catch (_e) { /* not configured */ }
  // Real receiving bank accounts managed in backoffice (SiteBankAccount).
  // Only expose active accounts flagged showOnWebsite; never leak internal
  // mock balances/capital. Members use these to know where to transfer.
  const bankAccounts = await listPublicBankAccounts(req.siteId);

  // Slip anti-duplicate: if the logged-in member already has a slip deposit
  // still awaiting review (admin hasn't cleared it yet), block a second slip so
  // they can't spam. The member frontend disables the slip submit when true.
  // This route is PUBLIC (no auth middleware), so softly decode the token here
  // to know who is asking — never throw if it's missing/invalid.
  let hasPendingSlip = false;
  let uid = req.userId || (req.user && req.user.id) || null;
  if (!uid) {
    try {
      const header = req.headers.authorization || "";
      const [scheme, token] = header.split(" ");
      if (scheme === "Bearer" && token) {
        const payload = jwt.verify(token, env.jwtSecret);
        if (payload && payload.type === "member" && (!payload.siteId || payload.siteId === req.siteId)) {
          uid = payload.sub;
        }
      }
    } catch (_e) { /* anonymous — leave uid null */ }
  }
  if (uid) {
    try {
      const pending = await prisma.depositTransaction.findFirst({
        where: {
          siteId: req.siteId,
          userId: uid,
          channel: { contains: "สลิป" },
          status: { in: ["pending", "checking"] },
        },
        select: { id: true },
      });
      hasPendingSlip = Boolean(pending);
    } catch (_e) { /* non-fatal */ }
  }

  // PromptPay QR (no-gateway) — expose enabled + timer + note (never the IDs list).
  let promptpayQr = false;
  let promptpayTimerSeconds = 600;
  let promptpayNote = null;
  try {
    const pp = await promptpayService.getConfig(req.siteId);
    promptpayQr = !!pp.enabled;
    promptpayTimerSeconds = pp.timerSeconds;
    promptpayNote = pp.note;
  } catch (_e) { /* not configured */ }

  return success(res, {
    slipAuto, truemoney, truemoneyMobile, truemoneyWebhook,
    truemoneyWebhookMobile, omise, omisePublicKey, bankAccounts,
    hasPendingSlip,
    promptpayQr, promptpayTimerSeconds, promptpayNote,
  });
}

// Mask an account number keeping first 3 + last 3 digits (e.g. 123-xxx-789).
function maskAccountNumber(value) {
  const raw = String(value || "").replace(/\s+/g, "");
  if (raw.length <= 6) return raw;
  const head = raw.slice(0, 3);
  const tail = raw.slice(-3);
  return `${head}-xxx-${tail}`;
}

// Load the site's receiving bank accounts that the backoffice has flagged to
// show on the member deposit page. Returns SAFE public fields only.
async function listPublicBankAccounts(siteId) {
  try {
    const rows = await prisma.siteBankAccount.findMany({
      where: { siteId, status: "active" },
      orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
    });
    return rows
      .filter((r) => {
        const meta = r.metadata && typeof r.metadata === "object" ? r.metadata : {};
        // Show only when explicitly enabled for the website.
        return meta.showOnWebsite === true;
      })
      .map((r) => {
        const meta = r.metadata && typeof r.metadata === "object" ? r.metadata : {};
        // depositMode: "manual" = customer transfers themselves, admin tops up by
        // hand (no API binding). "auto" = an automated check exists. Default manual
        // so an account with no API binding still works as a display-only account.
        const depositMode = meta.depositMode === "auto" ? "auto" : "manual";
        return {
          id: r.id,
          type: r.type || "bank",
          bankCode: r.bankCode || "",
          bankName: r.bankName || "",
          accountName: r.accountName || "",
          // Show the FULL account number to members (per product decision) so
          // they can copy it exactly. `masked` kept for any legacy caller.
          accountNumber: r.accountNumber || "",
          masked: r.accountNumber || "",
          phone: r.phone || null,
          isDefault: Boolean(r.isDefault),
          // Uploaded bank logo (from backoffice). Member card shows this image
          // when set, else falls back to the color+initials chip.
          logoUrl: typeof meta.logoUrl === "string" ? meta.logoUrl : "",
          depositMode,
          // Optional instruction shown to the member (e.g. "โอนแล้วแจ้งแอดมิน").
          note: typeof meta.depositNote === "string" ? meta.depositNote : "",
        };
      });
  } catch (_e) {
    return [];
  }
}

async function profileGates(req, res) {
  const cfg = await activityConfig.get(req.siteId, "profile_gates");
  const value = cfg && cfg.value ? cfg.value : {};
  const gates = value.gates && typeof value.gates === "object" ? value.gates : {};
  // Coerce every gate to a boolean; if the whole feature is disabled, no gating.
  const enabled = cfg.enabled !== false;
  const out = {};
  for (const [k, v] of Object.entries(gates)) out[k] = enabled ? v !== false : false;
  return success(res, { enabled, gates: out });
}

// Public avatar gallery. Admin uploads a set of ready-made avatars; members
// pick one for their profile. Returns only enabled items with a valid image
// url. The member "set avatar" endpoint validates the chosen url against this
// same list, so members can never point their avatar at an arbitrary URL.
async function avatars(req, res) {
  const cfg = await activityConfig.get(req.siteId, "avatar_gallery");
  const value = cfg && cfg.value ? cfg.value : {};
  const enabled = cfg.enabled !== false;
  const list = Array.isArray(value.avatars) ? value.avatars : [];
  const out = enabled
    ? list
        .filter((a) => a && a.enabled !== false)
        .map((a) => ({ id: String(a.id || ""), url: safeImg(a.url) }))
        .filter((a) => a.url)
    : [];
  return success(res, { enabled, avatars: out });
}

// Public "ช่องทางการสมัคร" (register sources) list. The member register form
// shows these in the "รู้จักเราจากช่องทางไหน" dropdown. Admin-managed via
// activity-config "register_sources". Returns only enabled items with a name.
async function registerSources(req, res) {
  const cfg = await activityConfig.get(req.siteId, "register_sources");
  const value = cfg && cfg.value ? cfg.value : {};
  const enabled = cfg.enabled !== false;
  const list = Array.isArray(value.sources) ? value.sources : [];
  const out = enabled
    ? list
        .filter((s) => s && s.enabled !== false)
        .map((s) => ({ key: String(s.key || s.name || "").trim(), name: String(s.name || s.key || "").trim() }))
        .filter((s) => s.name)
    : [];
  return success(res, { enabled, sources: out });
}

// Public articles (CMS) - published only. Members read these in the news feed.
async function articles(req, res) {
  return success(res, await articleService.listPublic({ siteId: req.siteId, query: req.query }));
}

async function articleBySlug(req, res) {
  return success(res, await articleService.getPublicBySlug({ siteId: req.siteId, slug: req.params.slug }));
}

// Public FLING77 home-lobby layout (hero slides, curated featured provider,
// per-vendor logo/pill/promo images, social links, optional ranking override).
// Admin-configurable via /admin/activity-configs/home_config; the member
// home-editor.js reads this as its source of truth (localStorage is only an
// offline cache/fallback now). Defaults come from the activityConfig store so a
// site that has never been edited still returns a usable layout.
async function homeConfig(req, res) {
  const cfg = await activityConfig.get(req.siteId, "home_config");
  const value = cfg && cfg.value && typeof cfg.value === "object" ? cfg.value : {};
  const asObject = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
  const slides = Array.isArray(value.slides) ? value.slides : [];
  return success(res, {
    enabled: cfg.enabled !== false,
    name: value.name || "หน้าแรก FLING77",
    slides: slides.slice(0, 4).map((s) => {
      const slide = asObject(s);
      return {
        img: String(slide.img || ""),
        tag1: String(slide.tag1 || ""),
        tag2: String(slide.tag2 || ""),
        title: String(slide.title || ""),
        sub: String(slide.sub || ""),
        btn: String(slide.btn || ""),
        link: slide.link ? safeUrl(slide.link) : "",
      };
    }),
    featuredProvider: String(value.featuredProvider || ""),
    providerLogos: asObject(value.providerLogos),
    pillIcons: asObject(value.pillIcons),
    socialLinks: asObject(value.socialLinks),
    promoImages: asObject(value.promoImages),
    rankingTiers: Array.isArray(value.rankingTiers) ? value.rankingTiers : null,
    updatedAt: cfg.updatedAt || null,
  });
}

module.exports = {
  config,
  homeConfig,
  helpLinks,
  webAlerts,
  featuredSections,
  profileGates,
  avatars,
  registerSources,
  depositConfig,
  articles,
  articleBySlug,
};
