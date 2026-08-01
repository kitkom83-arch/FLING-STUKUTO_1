"use strict";

const prisma = require("../config/prisma");

const CATEGORIES = ["news", "promotion", "guide", "review"];
const CTA_TYPES = ["none", "internal", "external"];
// In-app deep-link destinations the member portal knows how to open.
const CTA_TARGETS = [
  "promotions", "deposit", "withdraw", "wallet", "rebates",
  "tournaments", "revenue", "shop", "games", "contact", "home",
];

function slugify(input) {
  const base = String(input || "").trim().toLowerCase()
    .replace(/[^\w\u0E00-\u0E7F]+/g, "-") // keep thai + word chars
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  return base || `article-${Date.now()}`;
}

async function uniqueSlug(siteId, desired, excludeId = null) {
  let slug = slugify(desired);
  let i = 1;
  // Loop until we find a slug not used by another article on this site.
  // eslint-disable-next-line no-constant-condition
  while (true) {
    const existing = await prisma.article.findFirst({ where: { siteId, slug } });
    if (!existing || existing.id === excludeId) return slug;
    i += 1;
    slug = `${slugify(desired)}-${i}`;
  }
}

function normalizeTags(tags) {
  if (Array.isArray(tags)) return tags.map((t) => String(t).trim()).filter(Boolean).join(",");
  return String(tags || "").split(",").map((t) => t.trim()).filter(Boolean).join(",");
}

function publicArticle(a) {
  return {
    id: a.id,
    title: a.title,
    slug: a.slug,
    summary: a.summary || "",
    content: a.content || "",
    category: a.category,
    coverImage: a.coverImage || "",
    tags: a.tags ? a.tags.split(",").filter(Boolean) : [],
    pinned: a.pinned,
    showOnHome: a.showOnHome,
    badge: a.badge || "",
    ctaType: a.ctaType || "none",
    ctaLabel: a.ctaLabel || "",
    ctaTarget: a.ctaTarget || "",
    ctaUrl: a.ctaUrl || "",
    publishAt: a.publishAt || null,
    expireAt: a.expireAt || null,
    popup: Boolean(a.popup),
    publishedAt: a.publishedAt,
    createdAt: a.createdAt,
  };
}

function adminArticle(a) {
  return { ...publicArticle(a), status: a.status, sortOrder: a.sortOrder, updatedAt: a.updatedAt };
}

// ---- Public / member ----
async function listPublic({ siteId, query = {} }) {
  const where = { siteId, status: "published" };
  if (query.category && CATEGORIES.includes(query.category)) where.category = query.category;
  if (query.home === "1" || query.home === true) where.showOnHome = true;
  // Scheduled publish + auto-expire: hide articles whose publish time hasn't
  // arrived yet, and hide those past their expire time. Evaluated at query time
  // (no cron). AND the two windows so both must pass.
  const now = new Date();
  where.AND = [
    { OR: [{ publishAt: null }, { publishAt: { lte: now } }] },
    { OR: [{ expireAt: null }, { expireAt: { gte: now } }] },
  ];
  const rows = await prisma.article.findMany({
    where,
    orderBy: [{ pinned: "desc" }, { sortOrder: "asc" }, { publishedAt: "desc" }, { createdAt: "desc" }],
    take: Math.min(Number(query.limit || 50), 100),
  });
  return rows.map(publicArticle);
}

async function getPublicBySlug({ siteId, slug }) {
  const a = await prisma.article.findFirst({ where: { siteId, slug, status: "published" } });
  if (!a) { const e = new Error("Article not found"); e.statusCode = 404; throw e; }
  return publicArticle(a);
}

// ---- Admin ----
async function listAdmin({ siteId, query = {} }) {
  const where = { siteId };
  if (query.status) where.status = String(query.status);
  if (query.category && CATEGORIES.includes(query.category)) where.category = query.category;
  const rows = await prisma.article.findMany({
    where,
    orderBy: [{ pinned: "desc" }, { sortOrder: "asc" }, { updatedAt: "desc" }],
    take: Math.min(Number(query.limit || 100), 200),
  });
  const counts = await prisma.article.groupBy({ by: ["status"], where: { siteId }, _count: true });
  const summary = { total: rows.length, published: 0, draft: 0 };
  for (const c of counts) { if (c.status === "published") summary.published = c._count; if (c.status === "draft") summary.draft = c._count; }
  return { summary, rows: rows.map(adminArticle) };
}

function buildData(body, { partial = false } = {}) {
  const data = {};
  if (!partial || body.title !== undefined) {
    const title = String(body.title || "").trim();
    if (!title) { const e = new Error("title is required"); e.statusCode = 400; throw e; }
    data.title = title.slice(0, 200);
  }
  if (body.summary !== undefined) data.summary = body.summary == null ? null : String(body.summary).slice(0, 500);
  if (body.content !== undefined) data.content = String(body.content || "").slice(0, 20000);
  if (body.category !== undefined) data.category = CATEGORIES.includes(body.category) ? body.category : "news";
  if (body.coverImage !== undefined) data.coverImage = body.coverImage == null || body.coverImage === "" ? null : String(body.coverImage).slice(0, 500);
  if (body.tags !== undefined) data.tags = normalizeTags(body.tags) || null;
  if (body.pinned !== undefined) data.pinned = Boolean(body.pinned);
  if (body.showOnHome !== undefined) data.showOnHome = Boolean(body.showOnHome);
  if (body.sortOrder !== undefined) data.sortOrder = Math.max(0, Number(body.sortOrder) || 0);
  if (body.status !== undefined) data.status = body.status === "published" ? "published" : "draft";
  if (body.badge !== undefined) data.badge = body.badge == null || body.badge === "" ? null : String(body.badge).slice(0, 40);
  if (body.ctaType !== undefined) data.ctaType = CTA_TYPES.includes(body.ctaType) ? body.ctaType : "none";
  if (body.ctaLabel !== undefined) data.ctaLabel = body.ctaLabel == null || body.ctaLabel === "" ? null : String(body.ctaLabel).slice(0, 60);
  if (body.ctaTarget !== undefined) data.ctaTarget = CTA_TARGETS.includes(body.ctaTarget) ? body.ctaTarget : null;
  if (body.ctaUrl !== undefined) {
    const raw = body.ctaUrl == null ? "" : String(body.ctaUrl).trim();
    // Only allow safe http(s) external links.
    data.ctaUrl = /^https?:\/\//i.test(raw) ? raw.slice(0, 500) : null;
  }
  if (body.publishAt !== undefined) {
    if (body.publishAt == null || body.publishAt === "") data.publishAt = null;
    else { const d = new Date(body.publishAt); data.publishAt = isNaN(d.getTime()) ? null : d; }
  }
  if (body.expireAt !== undefined) {
    if (body.expireAt == null || body.expireAt === "") data.expireAt = null;
    else { const d = new Date(body.expireAt); data.expireAt = isNaN(d.getTime()) ? null : d; }
  }
  if (body.popup !== undefined) data.popup = Boolean(body.popup);
  // Keep CTA fields coherent: if type=none, clear the rest so stale values don't leak.
  if (data.ctaType === "none") { data.ctaLabel = null; data.ctaTarget = null; data.ctaUrl = null; }
  return data;
}

async function create({ siteId, body }) {
  const data = buildData(body || {});
  data.slug = await uniqueSlug(siteId, body.slug || data.title);
  if (data.status === "published") data.publishedAt = new Date();
  const created = await prisma.article.create({ data: { siteId, ...data } });
  // Fire Web Push to members when a message is published now (not scheduled for
  // later). Best-effort: never let a push error break the broadcast.
  const publishedNow = created.status === "published" && (!created.publishAt || new Date(created.publishAt) <= new Date());
  if (publishedNow) {
    try {
      const pushService = require("./push.service");
      pushService.sendToSite(siteId, {
        title: created.title || "ประกาศใหม่",
        body: (created.summary || created.content || "").slice(0, 120),
        icon: created.coverImage || "/member/icons/icon-192.png",
        url: "/member/",
      }).catch(() => {});
    } catch (_e) { /* push disabled */ }
  }
  return adminArticle(created);
}

async function update({ siteId, id, body }) {
  const before = await prisma.article.findFirst({ where: { id, siteId } });
  if (!before) { const e = new Error("Article not found"); e.statusCode = 404; throw e; }
  const data = buildData(body || {}, { partial: true });
  if (body.slug !== undefined || (data.title && data.title !== before.title && !before.slug)) {
    data.slug = await uniqueSlug(siteId, body.slug || data.title || before.title, id);
  }
  // Set publishedAt the first time it becomes published.
  if (data.status === "published" && before.status !== "published") data.publishedAt = new Date();
  const updated = await prisma.article.update({ where: { id: before.id }, data });
  return adminArticle(updated);
}

async function remove({ siteId, id }) {
  const before = await prisma.article.findFirst({ where: { id, siteId } });
  if (!before) { const e = new Error("Article not found"); e.statusCode = 404; throw e; }
  await prisma.article.delete({ where: { id: before.id } });
  return { deleted: true, id };
}

module.exports = {
  CATEGORIES,
  listPublic,
  getPublicBySlug,
  listAdmin,
  create,
  update,
  remove,
};
