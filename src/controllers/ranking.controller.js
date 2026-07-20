const { success } = require("../utils/response");
const rankingService = require("../services/ranking.service");

async function myRanking(req, res) {
  const data = await rankingService.getMemberRanking(req.user.id, req.siteId);
  return success(res, data);
}

module.exports = { myRanking };
