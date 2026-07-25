const { z } = require("zod");
const { success, fail } = require("../utils/response");
const shopService = require("../services/shop.service");
const { logAdminAction } = require("../services/adminLog.service");

// ---- Member ----
async function list(req, res) {
  return success(res, await shopService.listItems(req.siteId));
}

const redeemSchema = z.object({ itemId: z.string().min(1) });
async function redeem(req, res) {
  const parsed = redeemSchema.safeParse(req.body);
  if (!parsed.success) return fail(res, "Invalid redeem payload", 422);
  return success(res, await shopService.redeem(req.user.id, req.siteId, parsed.data.itemId));
}

// ---- Admin ----
async function adminList(req, res) {
  return success(res, await shopService.listItems(req.siteId, { includeInactive: true }));
}

const itemSchema = z.object({
  name: z.string().trim().min(1),
  description: z.string().optional().nullable(),
  pricePoints: z.union([z.string(), z.number()]),
  rewardType: z.enum(["credit", "diamond", "item"]).default("credit"),
  rewardValue: z.union([z.string(), z.number()]).optional(),
  stock: z.union([z.string(), z.number()]).optional(),
  status: z.enum(["active", "inactive"]).default("active"),
  sortOrder: z.union([z.string(), z.number()]).optional(),
  reason: z.string().optional(),
});

async function adminCreate(req, res) {
  const parsed = itemSchema.safeParse(req.body);
  if (!parsed.success) return fail(res, "Invalid item payload", 422, { issues: parsed.error.issues });
  const item = await shopService.createItem(req.siteId, parsed.data);
  await logAdminAction({ admin: req.admin, action: "shop.item.create", targetType: "shop_item", targetId: item.id, after: item, req, siteId: req.siteId });
  return success(res, item, 201);
}

async function adminUpdate(req, res) {
  const parsed = itemSchema.partial().safeParse(req.body);
  if (!parsed.success) return fail(res, "Invalid item payload", 422, { issues: parsed.error.issues });
  const item = await shopService.updateItem(req.siteId, req.params.id, parsed.data);
  await logAdminAction({ admin: req.admin, action: "shop.item.update", targetType: "shop_item", targetId: item.id, after: item, req, siteId: req.siteId });
  return success(res, item);
}

// Admin: shop redemption history.
async function adminRedemptions(req, res) {
  return success(res, await shopService.listRedemptions(req.siteId, { limit: req.query.limit }));
}

async function adminDelete(req, res) {
  const result = await shopService.deleteItem(req.siteId, req.params.id);
  await logAdminAction({ admin: req.admin, action: "shop.item.delete", targetType: "shop_item", targetId: req.params.id, req, siteId: req.siteId });
  return success(res, result);
}

module.exports = { list, redeem, adminList, adminCreate, adminUpdate, adminRedemptions, adminDelete };
