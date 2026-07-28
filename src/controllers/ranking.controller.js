const { success } = require("../utils/response");
const rankingService = require("../services/ranking.service");
const rankingActivity = require("../services/rankingActivity.service");

async function myRanking(req, res) {
  const data = await rankingService.getMemberRanking(req.user.id, req.siteId);
  return success(res, data);
}

// Admin: grant ranking activity points to a member by hand ("แจกแต้มเอง").
// Body: { userId, points, note? }. Points must be a positive number.
async function grantPoints(req, res) {
  const userId = req.body && req.body.userId ? String(req.body.userId) : "";
  const points = Number(req.body && req.body.points);
  if (!userId) {
    const error = new Error("ต้องระบุสมาชิก (userId)");
    error.statusCode = 400;
    throw error;
  }
  if (!Number.isFinite(points) || points <= 0) {
    const error = new Error("จำนวนแต้มต้องมากกว่า 0");
    error.statusCode = 400;
    throw error;
  }
  const log = await rankingActivity.award(req.siteId, userId, "manual", {
    points,
    note: (req.body && req.body.note) ? String(req.body.note) : "แอดมินแจกแต้มแรงกิ้ง",
    refType: "manual",
    refId: (req.admin && req.admin.id) ? String(req.admin.id) : null,
  });
  const total = await rankingActivity.totalPoints(req.siteId, userId);
  return success(res, { granted: Boolean(log), points, total });
}

// Admin: view a member's ranking (tier + power + activity breakdown).
async function memberRankingAdmin(req, res) {
  const userId = String(req.params.userId || "");
  const [ranking, breakdown] = await Promise.all([
    rankingService.getMemberRanking(userId, req.siteId),
    rankingActivity.breakdown(req.siteId, userId),
  ]);
  return success(res, { ...ranking, activityBreakdown: breakdown });
}

module.exports = { myRanking, grantPoints, memberRankingAdmin };
