const jwt = require("jsonwebtoken");
const { success } = require("../utils/response");
const promotionService = require("../services/promotion.service");
const env = require("../config/env");

// This route is PUBLIC (no auth middleware). Softly decode a member Bearer
// token — if present + valid — so we can hide group-restricted promos from
// members who don't qualify. Never throws when missing/invalid (stays anonymous).
function softMemberId(req) {
  let uid = req.userId || (req.user && req.user.id) || null;
  if (uid) return uid;
  try {
    const header = req.headers.authorization || "";
    const [scheme, token] = header.split(" ");
    if (scheme === "Bearer" && token) {
      const payload = jwt.verify(token, env.jwtSecret);
      if (payload && payload.type === "member" && (!payload.siteId || payload.siteId === req.siteId)) {
        return payload.sub;
      }
    }
  } catch (_e) { /* anonymous */ }
  return null;
}

async function list(req, res) {
  const userId = softMemberId(req);
  return success(res, await promotionService.listPromotions(req.siteId, userId));
}

async function claim(req, res) {
  return success(res, await promotionService.claimPromotion(req.user.id, req.siteId, req.params.id), 201);
}

module.exports = {
  list,
  claim,
};
