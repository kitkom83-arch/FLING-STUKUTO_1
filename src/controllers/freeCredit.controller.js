const { success } = require("../utils/response");
const freeCreditService = require("../services/freeCredit.service");

async function status(req, res) {
  return success(res, await freeCreditService.getStatus(req.user.id, req.siteId));
}

async function claim(req, res) {
  return success(res, await freeCreditService.claim(req.user.id, req.siteId));
}

module.exports = { status, claim };
