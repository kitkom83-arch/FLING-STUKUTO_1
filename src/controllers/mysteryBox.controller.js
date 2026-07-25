const { z } = require("zod");
const { success, fail } = require("../utils/response");
const boxService = require("../services/mysteryBox.service");
const { logAdminAction } = require("../services/adminLog.service");

// ---- Member ----
async function list(req, res) {
  return success(res, await boxService.listBoxes(req.siteId));
}

const openSchema = z.object({ boxId: z.string().min(1) });
async function open(req, res) {
  const parsed = openSchema.safeParse(req.body);
  if (!parsed.success) return fail(res, "Invalid open payload", 422);
  return success(res, await boxService.open(req.user.id, req.siteId, parsed.data.boxId));
}

// ---- Admin ----
async function adminList(req, res) {
  return success(res, await boxService.listBoxes(req.siteId, { includeInactive: true }));
}

const prizeSchema = z.object({
  label: z.string().min(1),
  rewardType: z.enum(["credit", "diamond", "point"]).default("point"),
  rewardValue: z.union([z.string(), z.number()]),
  weight: z.union([z.string(), z.number()]),
});
const boxSchema = z.object({
  name: z.string().trim().min(1),
  pricePoints: z.union([z.string(), z.number()]),
  prizes: z.array(prizeSchema).optional(),
  status: z.enum(["active", "inactive"]).default("active"),
  sortOrder: z.union([z.string(), z.number()]).optional(),
  reason: z.string().optional(),
});

async function adminCreate(req, res) {
  const parsed = boxSchema.safeParse(req.body);
  if (!parsed.success) return fail(res, "Invalid box payload", 422, { issues: parsed.error.issues });
  const box = await boxService.createBox(req.siteId, parsed.data);
  await logAdminAction({ admin: req.admin, action: "box.create", targetType: "mystery_box", targetId: box.id, after: box, req, siteId: req.siteId });
  return success(res, box, 201);
}

async function adminUpdate(req, res) {
  const parsed = boxSchema.partial().safeParse(req.body);
  if (!parsed.success) return fail(res, "Invalid box payload", 422, { issues: parsed.error.issues });
  const box = await boxService.updateBox(req.siteId, req.params.id, parsed.data);
  await logAdminAction({ admin: req.admin, action: "box.update", targetType: "mystery_box", targetId: box.id, after: box, req, siteId: req.siteId });
  return success(res, box);
}

// Admin: box open history.
async function adminOpens(req, res) {
  return success(res, await boxService.listOpens(req.siteId, { limit: req.query.limit }));
}

async function adminDelete(req, res) {
  const result = await boxService.deleteBox(req.siteId, req.params.id);
  await logAdminAction({ admin: req.admin, action: "box.delete", targetType: "mystery_box", targetId: req.params.id, req, siteId: req.siteId });
  return success(res, result);
}

module.exports = { list, open, adminList, adminCreate, adminUpdate, adminOpens, adminDelete };
