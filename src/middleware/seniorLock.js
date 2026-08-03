// Senior-lock enforcement for CHILD sites. When the senior owner locks a system
// (metadata.seniorControl.locked = true, e.g. overdue billing), that site's
// member-facing money actions (login/register/deposit) are blocked. Admin access
// is NOT affected so the operator can still resolve the situation.

function siteIsSeniorLocked(site) {
  const meta = site && site.setting && site.setting.metadata;
  const sc = meta && typeof meta === "object" ? meta.seniorControl : null;
  return !!(sc && typeof sc === "object" && sc.locked);
}

function siteSeniorLockReason(site) {
  const meta = site && site.setting && site.setting.metadata;
  const sc = meta && typeof meta === "object" ? meta.seniorControl : null;
  return (sc && typeof sc === "object" && typeof sc.lockReason === "string") ? sc.lockReason : "";
}

// Throw a 423 (Locked) if the resolved site is senior-locked. Call at the top of
// member login/register/deposit handlers. req.site is attached by siteResolver.
function assertSiteNotSeniorLocked(req) {
  if (siteIsSeniorLocked(req.site)) {
    const reason = siteSeniorLockReason(req.site);
    const error = new Error(reason ? ("ระบบถูกระงับชั่วคราว: " + reason) : "ระบบถูกระงับชั่วคราว กรุณาติดต่อผู้ดูแล");
    error.statusCode = 423;
    error.code = "SITE_SENIOR_LOCKED";
    throw error;
  }
}

module.exports = { siteIsSeniorLocked, siteSeniorLockReason, assertSiteNotSeniorLocked };
