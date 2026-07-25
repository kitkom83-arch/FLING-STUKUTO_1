const { success } = require("../utils/response");
const freeCreditService = require("../services/freeCredit.service");

async function status(req, res) {
  return success(res, await freeCreditService.getStatus(req.user.id, req.siteId));
}

async function claim(req, res) {
  return success(res, await freeCreditService.claim(req.user.id, req.siteId));
}

// Admin: claim history + config (daily amount).
async function adminClaims(req, res) {
  return success(res, await freeCreditService.listClaims(req.siteId, { limit: req.query.limit }));
}
async function adminGetConfig(req, res) {
  return success(res, await freeCreditService.getConfig(req.siteId));
}
async function adminSetConfig(req, res) {
  return success(res, await freeCreditService.setConfig(req.siteId, req.body || {}));
}

module.exports = { status, claim, adminClaims, adminGetConfig, adminSetConfig };
