const prisma = require("../config/prisma");
const env = require("../config/env");
const { fail } = require("../utils/response");
const { buildLocalDemoSite } = require("../utils/adminLocalAuth");

function normalizeDomain(value) {
  if (!value) return null;
  return String(value).trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
}

function currentNodeEnv() {
  return String(process.env.NODE_ENV || env.nodeEnv || "").trim().toLowerCase();
}

function currentAppEnv() {
  return String(process.env.APP_ENV || "").trim().toLowerCase();
}

const LOCAL_FALLBACK_NODE_ENVS = new Set(["development", "development-local", "test"]);

async function getDevelopmentFallbackSite() {
  if (!LOCAL_FALLBACK_NODE_ENVS.has(currentNodeEnv())) return null;
  return prisma.site.findUnique({
    where: { code: String(process.env.LOCAL_SMOKE_SITE_CODE || "PG77").trim().toUpperCase() },
    include: { setting: true, theme: true },
  });
}

function localDemoSiteFallbackAllowed() {
  const nodeEnv = currentNodeEnv();
  return (
    (nodeEnv === "development-local" || nodeEnv === "test") &&
    currentAppEnv() === "local-test"
  );
}

function buildLocalDemoFallbackSite(siteCode) {
  return buildLocalDemoSite(siteCode || "PG77");
}

async function resolveSiteForRequest(req) {
  const siteCode = req.headers["x-site-code"];
  const siteDomain = normalizeDomain(req.headers["x-site-domain"]);
  const host = normalizeDomain(req.headers.host);

  // Local demo is explicitly limited to local-safe environments.
  // It must not depend on database availability.
  if (localDemoSiteFallbackAllowed()) {
    return buildLocalDemoFallbackSite(siteCode);
  }

  try {
    let site = null;

    if (siteCode) {
      site = await prisma.site.findUnique({
        where: { code: String(siteCode).trim().toUpperCase() },
        include: { setting: true, theme: true },
      });
    }

    const domainCandidates = [siteDomain, host, host ? host.split(":")[0] : null].filter(Boolean);
    for (const domain of domainCandidates) {
      if (site) break;
      const domainRow = await prisma.siteDomain.findFirst({
        where: { domain, status: "active" },
        include: { site: { include: { setting: true, theme: true } } },
      });
      if (domainRow?.site?.status === "active") site = domainRow.site;
    }

    if (!site || site.status !== "active") {
      site = await getDevelopmentFallbackSite();
    }

    if (site?.status === "active") return site;

    return localDemoSiteFallbackAllowed()
      ? buildLocalDemoFallbackSite(siteCode)
      : null;
  } catch (error) {
    if (localDemoSiteFallbackAllowed()) {
      return buildLocalDemoFallbackSite(siteCode);
    }
    throw error;
  }
}

function attachSiteToRequest(req, site) {
  req.site = site;
  req.siteId = site.id;
  req.siteCode = site.code;
}

async function siteResolver(req, res, next) {
  try {
    const site = await resolveSiteForRequest(req);
    if (!site) return fail(res, "Site not found", 404, {});

    attachSiteToRequest(req, site);
    return next();
  } catch (error) {
    return next(error);
  }
}

module.exports = siteResolver;
module.exports.resolveSiteForRequest = resolveSiteForRequest;
module.exports.attachSiteToRequest = attachSiteToRequest;
