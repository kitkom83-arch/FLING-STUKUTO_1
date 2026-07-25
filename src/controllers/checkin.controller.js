const { success } = require("../utils/response");
const checkinService = require("../services/checkin.service");

async function status(req, res) {
  return success(res, await checkinService.getStatus(req.user.id, req.siteId));
}

async function checkin(req, res) {
  return success(res, await checkinService.checkin(req.user.id, req.siteId));
}

// Admin: check-in history across all members.
async function adminRecords(req, res) {
  return success(res, await checkinService.listRecords(req.siteId, { limit: req.query.limit }));
}

module.exports = { status, checkin, adminRecords };
