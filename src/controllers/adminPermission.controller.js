const { z } = require("zod");
const { success } = require("../utils/response");
const {
  PERMISSIONS,
  resolveAdminPermissions,
  getAdminPermissions,
  permissionCatalog,
  listRoles: listRoleCatalog,
  getRole,
} = require("../services/adminPermission.service");
const {
  listAdminWorkSchedules,
  getAdminWorkSchedule,
  listAdminWorkScheduleAuditLogs,
} = require("../services/adminWorkSchedule.service");
const { executeGovernedWrite } = require("../services/adminGovernance.service");

const reasonSchema = z.string().trim().min(1).max(500);

const assignRoleSchema = z.object({
  role: z.string().min(1),
  permissions: z.array(z.string()).optional().nullable(),
  reason: reasonSchema,
});

const updateRolePermissionsSchema = z.object({
  permissions: z.array(z.string()),
  reason: reasonSchema,
});

const workScheduleSchema = z.object({
  enabled: z.boolean().optional(),
  timezone: z.string().min(1).optional(),
  allowedDays: z.array(z.string().min(1)).optional(),
  startTime: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/).optional(),
  endTime: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/).optional(),
  forceLogoutWhenScheduleEnds: z.boolean().optional(),
  idleTimeoutMinutes: z.number().int().min(1).max(1440).optional(),
  reason: reasonSchema,
  emergencyOverride: z
    .object({
      enabled: z.boolean().optional(),
      expiresAt: z.string().datetime().nullable().optional(),
      reason: z.string().max(500).nullable().optional(),
    })
    .optional(),
});

const overrideSchema = z.object({
  expiresAt: z.string().datetime(),
  reason: reasonSchema,
});

const disableOverrideSchema = z.object({
  reason: reasonSchema,
});

async function listRoles(req, res) {
  return success(res, await listRoleCatalog({ siteId: req.siteId, siteCode: req.siteCode }));
}

async function listPermissions(req, res) {
  return success(res, PERMISSIONS);
}

async function listPermissionCatalog(req, res) {
  return success(res, permissionCatalog());
}

async function roleDetail(req, res) {
  return success(res, await getRole({ role: req.params.role, siteId: req.siteId, siteCode: req.siteCode }));
}

async function me(req, res) {
  const result = await resolveAdminPermissions(req.admin, req.siteId);
  return success(res, { ...result, siteCode: req.siteCode });
}

async function getAdmin(req, res) {
  return success(
    res,
    await getAdminPermissions({
      adminId: req.params.id,
      siteId: req.siteId,
    })
  );
}

async function assignAdminRole(req, res) {
  const data = assignRoleSchema.parse(req.body);
  const governed = await executeGovernedWrite({
    req,
    operation: "admin.role.assign",
    targetId: req.params.id,
    requireApproval: true,
  });
  return success(res, governed, governed.status === "pending_approval" ? 202 : 200);
}

async function patchRolePermissions(req, res) {
  const data = updateRolePermissionsSchema.parse(req.body);
  const governed = await executeGovernedWrite({
    req,
    operation: "admin.role.permissions.update",
    targetId: req.params.role,
    requireApproval: true,
  });
  return success(res, governed, governed.status === "pending_approval" ? 202 : 200);
}

function targetAdminId(req) {
  return req.params.adminId || req.params.id;
}

async function listWorkSchedules(req, res) {
  return success(res, await listAdminWorkSchedules({ siteId: req.siteId, query: req.query }));
}

async function getWorkSchedule(req, res) {
  return success(res, await getAdminWorkSchedule(targetAdminId(req), req.siteId));
}

async function patchWorkSchedule(req, res) {
  const data = workScheduleSchema.parse(req.body);
  const governed = await executeGovernedWrite({
    req,
    operation: "admin.schedule.update",
    targetId: targetAdminId(req),
  });
  return success(res, governed);
}

async function postWorkScheduleOverride(req, res) {
  const data = overrideSchema.parse(req.body);
  const governed = await executeGovernedWrite({
    req,
    operation: "admin.schedule.override.enable",
    targetId: targetAdminId(req),
    requireApproval: true,
  });
  return success(res, governed, governed.status === "pending_approval" ? 202 : 200);
}

async function deleteWorkScheduleOverride(req, res) {
  const data = disableOverrideSchema.parse(req.body || {});
  const governed = await executeGovernedWrite({
    req,
    operation: "admin.schedule.override.disable",
    targetId: targetAdminId(req),
    requireApproval: true,
  });
  return success(res, governed, governed.status === "pending_approval" ? 202 : 200);
}

async function listWorkScheduleAuditLogs(req, res) {
  return success(
    res,
    await listAdminWorkScheduleAuditLogs({
      targetAdminId: targetAdminId(req),
      siteId: req.siteId,
      query: req.query,
    })
  );
}

module.exports = {
  listRoles,
  listPermissions,
  listPermissionCatalog,
  roleDetail,
  me,
  getAdmin,
  assignAdminRole,
  patchRolePermissions,
  listWorkSchedules,
  getWorkSchedule,
  patchWorkSchedule,
  postWorkScheduleOverride,
  deleteWorkScheduleOverride,
  listWorkScheduleAuditLogs,
};
