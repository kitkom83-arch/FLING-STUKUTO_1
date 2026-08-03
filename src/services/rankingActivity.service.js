"use strict";

const prisma = require("../config/prisma");
const activityConfig = require("./activityConfig.service");

// Ranking activity points ("พลังกิจกรรม"). This is the 3rd input of the PG77
// power-style ranking, alongside lifetime deposit and lifetime play.
//
// Every gamified action awards points via award(); ranking.service later sums
// them per member and blends them by the admin-configured weight. The log is
// append-only so it stays fully auditable and can be reset per season.

const SOURCES = ["checkin", "wheel", "code", "box", "referral", "manual", "other"];

// Read the admin-configured points for a given source (falls back to defaults).
async function pointsFor(siteId, source) {
  try {
    const cfg = await activityConfig.get(siteId, "ranking");
    const ap = cfg && cfg.value && cfg.value.activityPoints;
    if (ap && ap[source] != null) {
      const n = Number(ap[source]);
      if (Number.isFinite(n) && n >= 0) return n;
    }
  } catch (_e) { /* fall through to defaults */ }
  const def = activityConfig.defaultFor ? activityConfig.defaultFor("ranking") : null;
  const ap = def && def.activityPoints;
  const n = ap && ap[source] != null ? Number(ap[source]) : 0;
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

// Award ranking activity points to a member. `points` overrides the configured
// amount when provided (used for manual admin grants); otherwise the amount is
// looked up from the admin ranking config for that source. Best-effort: never
// throws into the caller (a wheel/checkin flow must not fail because ranking
// logging hiccuped).
async function award(siteId, userId, source, opts = {}) {
  if (!siteId || !userId) return null;
  const src = SOURCES.includes(source) ? source : "other";
  try {
    let points = opts.points != null ? Number(opts.points) : await pointsFor(siteId, src);
    if (!Number.isFinite(points) || points <= 0) return null;
    return await prisma.rankingActivityLog.create({
      data: {
        siteId,
        userId,
        source: src,
        points,
        refType: opts.refType ? String(opts.refType) : null,
        refId: opts.refId ? String(opts.refId) : null,
        note: opts.note ? String(opts.note) : null,
      },
    });
  } catch (_e) {
    return null;
  }
}

// Lifetime activity points for a member.
async function totalPoints(siteId, userId) {
  try {
    const agg = await prisma.rankingActivityLog.aggregate({
      where: { siteId, userId },
      _sum: { points: true },
    });
    return agg._sum.points ? Number(agg._sum.points) : 0;
  } catch (_e) {
    return 0;
  }
}

// Points broken down by source (for admin dashboards).
async function breakdown(siteId, userId) {
  try {
    const rows = await prisma.rankingActivityLog.groupBy({
      by: ["source"],
      where: { siteId, userId },
      _sum: { points: true },
    });
    const out = {};
    for (const r of rows) out[r.source] = r._sum.points ? Number(r._sum.points) : 0;
    return out;
  } catch (_e) {
    return {};
  }
}

module.exports = { award, totalPoints, breakdown, pointsFor, SOURCES };
