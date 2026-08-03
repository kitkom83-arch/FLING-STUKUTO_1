const { z } = require("zod");
const { success, fail } = require("../utils/response");
const promotionService = require("../services/promotion.service");
const { logAdminAction } = require("../services/adminLog.service");

// Admin promotion management (local/mock). Guarded by permission + audit.
// Does NOT move real money; it manages promotion configuration rows that the
// member claim flow reads from.

const numeric = z.union([z.string(), z.number()]).optional().nullable();

const createSchema = z.object({
  title: z.string().trim().min(1).max(120),
  type: z.string().trim().min(1).default("deposit"),
  bonusType: z.enum(["percent", "fixed"]).default("percent"),
  minDeposit: numeric,
  maxDeposit: numeric,
  bonusValue: numeric,
  turnoverMultiplier: numeric,
  turnoverMethod: z.string().trim().optional().nullable(),
  maxWithdraw: numeric,
  maxWithdrawMultiplier: numeric,
  startAt: z.string().optional().nullable(),
  endAt: z.string().optional().nullable(),
  status: z.enum(["active", "inactive"]).default("active"),
  metadata: z.any().optional().nullable(),
  reason: z.string().trim().max(300).optional(),
});

const updateSchema = createSchema.partial();

const statusSchema = z.object({
  status: z.enum(["active", "inactive"]),
  reason: z.string().trim().max(300).optional(),
});

async function list(req, res) {
  return success(res, await promotionService.listAdminPromotionConfigs(req.siteId));
}

async function create(req, res) {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) return fail(res, "Invalid promotion payload", 422, { issues: parsed.error.issues });
  const promotion = await promotionService.createPromotion(req.siteId, parsed.data);
  await logAdminAction({
    admin: req.admin,
    action: "promotion.create",
    targetType: "promotion",
    targetId: promotion.id,
    after: promotion,
    req,
    siteId: req.siteId,
  });
  return success(res, promotion, 201);
}

async function update(req, res) {
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) return fail(res, "Invalid promotion payload", 422, { issues: parsed.error.issues });
  const before = await promotionService.getPromotion(req.siteId, req.params.id);
  if (!before) return fail(res, "Promotion not found", 404);
  const promotion = await promotionService.updatePromotion(req.siteId, req.params.id, parsed.data);
  await logAdminAction({
    admin: req.admin,
    action: "promotion.update",
    targetType: "promotion",
    targetId: promotion.id,
    before,
    after: promotion,
    req,
    siteId: req.siteId,
  });
  return success(res, promotion);
}

async function setStatus(req, res) {
  const parsed = statusSchema.safeParse(req.body);
  if (!parsed.success) return fail(res, "Invalid status payload", 422, { issues: parsed.error.issues });
  const before = await promotionService.getPromotion(req.siteId, req.params.id);
  if (!before) return fail(res, "Promotion not found", 404);
  const promotion = await promotionService.setPromotionStatus(req.siteId, req.params.id, parsed.data.status);
  await logAdminAction({
    admin: req.admin,
    action: parsed.data.status === "active" ? "promotion.enable" : "promotion.disable",
    targetType: "promotion",
    targetId: promotion.id,
    before: { status: before.status },
    after: { status: promotion.status, reason: parsed.data.reason || null },
    req,
    siteId: req.siteId,
  });
  return success(res, promotion);
}

async function remove(req, res) {
  const before = await promotionService.getPromotion(req.siteId, req.params.id);
  if (!before) return fail(res, "Promotion not found", 404);
  const result = await promotionService.deletePromotion(req.siteId, req.params.id);
  await logAdminAction({
    admin: req.admin,
    action: "promotion.delete",
    targetType: "promotion",
    targetId: req.params.id,
    before: { title: before.title, status: before.status },
    after: result,
    req,
    siteId: req.siteId,
  });
  return success(res, result);
}

module.exports = { list, create, update, setStatus, remove };
