const { z } = require("zod");
const { success, fail } = require("../utils/response");
const activityConfigService = require("../services/activityConfig.service");
const { logAdminAction } = require("../services/adminLog.service");

const ALLOWED_KEYS = ["checkin", "free_credit", "ranking", "point_rewards", "help_links", "featured_sections", "referral", "loss_rebate", "commission", "web_alerts", "avatar_gallery", "register_sources", "deposit_points", "profile_gates"];

const updateSchema = z.object({
  enabled: z.boolean().optional(),
  value: z.any().optional(),
  reason: z.string().trim().max(300).optional(),
});

async function list(req, res) {
  return success(res, await activityConfigService.list(req.siteId));
}

async function getOne(req, res) {
  const key = String(req.params.key || "");
  if (!ALLOWED_KEYS.includes(key)) return fail(res, "Unknown activity key", 404);
  return success(res, await activityConfigService.get(req.siteId, key));
}

async function update(req, res) {
  const key = String(req.params.key || "");
  if (!ALLOWED_KEYS.includes(key)) return fail(res, "Unknown activity key", 404);
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) return fail(res, "Invalid activity config payload", 422, { issues: parsed.error.issues });

  const before = await activityConfigService.get(req.siteId, key);
  const after = await activityConfigService.set(req.siteId, key, {
    enabled: parsed.data.enabled,
    value: parsed.data.value,
  });

  await logAdminAction({
    admin: req.admin,
    action: "activity.config.update",
    targetType: "activity_config",
    targetId: key,
    before: { enabled: before.enabled, value: before.value },
    after: { enabled: after.enabled, value: after.value, reason: parsed.data.reason || null },
    req,
    siteId: req.siteId,
  });

  return success(res, after);
}

module.exports = { list, getOne, update };
