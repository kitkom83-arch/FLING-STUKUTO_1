const { z } = require("zod");
const { success, fail } = require("../utils/response");
const pointRewardsService = require("../services/pointRewards.service");

const claimSchema = z.object({ rowId: z.union([z.string(), z.number()]) });

async function status(req, res) {
  return success(res, await pointRewardsService.getStatus(req.user.id, req.siteId));
}

async function claim(req, res) {
  const parsed = claimSchema.safeParse(req.body);
  if (!parsed.success) return fail(res, "Invalid claim payload", 422);
  return success(res, await pointRewardsService.claim(req.user.id, req.siteId, parsed.data.rowId));
}

module.exports = { status, claim };
