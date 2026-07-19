const { z } = require("zod");
const { logAdminAction } = require("./adminLog.service");
const memberService = require("./member.service");
const {
  assignRole,
  updateRolePermissions,
} = require("./adminPermission.service");
const {
  updateAdminWorkSchedule,
  enableEmergencyOverride,
  disableEmergencyOverride,
} = require("./adminWorkSchedule.service");

const reason = z.string().trim().min(1).max(500);
const targetId = z.string().trim().min(1);
const roleAssignment = z.object({
  role: z.string().trim().min(1),
  permissions: z.array(z.string().trim().min(1)).nullable().optional(),
  reason,
});
const rolePermissions = z.object({
  permissions: z.array(z.string().trim().min(1)),
  reason,
});
const workSchedule = z.object({
  enabled: z.boolean().optional(),
  timezone: z.string().trim().min(1).optional(),
  allowedDays: z.array(z.string().trim().min(1)).optional(),
  startTime: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/).optional(),
  endTime: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/).optional(),
  forceLogoutWhenScheduleEnds: z.boolean().optional(),
  idleTimeoutMinutes: z.number().int().min(1).max(1440).optional(),
  emergencyOverride: z
    .object({
      enabled: z.boolean().optional(),
      expiresAt: z.string().datetime().nullable().optional(),
      reason: z.string().max(500).nullable().optional(),
    })
    .optional(),
  reason,
});
const overrideEnable = z.object({ expiresAt: z.string().datetime(), reason });
const governedReason = z.object({ reason });
const siteSettings = z.object({
  lineUrl: z.string().optional().nullable(),
  telegramUrl: z.string().optional().nullable(),
  customerServiceUrl: z.string().optional().nullable(),
  announcement: z.string().optional().nullable(),
  maintenanceMode: z.boolean().optional(),
  reason,
}).strict();
const siteTheme = z.object({
  logoUrl: z.string().optional().nullable(),
  faviconUrl: z.string().optional().nullable(),
  primaryColor: z.string().optional(),
  secondaryColor: z.string().optional(),
  backgroundColor: z.string().optional(),
  layoutMode: z.string().optional(),
  customCss: z.string().optional().nullable(),
  reason,
}).strict();

function withTarget(schema, input, key) {
  return { [key]: targetId.parse(String(input.targetId)), ...schema.parse(input.body) };
}

async function updateSiteRecord({ tx, payload, actor, site, req, model, action, targetType }) {
  const { reason: changeReason, ...data } = payload;
  const before = await tx[model].findUnique({ where: { siteId: site.id } });
  const after = await tx[model].upsert({
    where: { siteId: site.id },
    update: data,
    create: { siteId: site.id, ...data },
  });
  await logAdminAction({
    tx,
    admin: actor,
    action,
    targetType,
    targetId: after.id,
    before,
    after,
    metadata: { reason: changeReason },
    req,
    siteId: site.id,
  });
  return after;
}

const OPERATIONS = Object.freeze({
  "admin.role.assign": {
    permission: "admin.roles.update",
    requireApproval: true,
    sanitize(input) {
      const payload = withTarget(roleAssignment, input, "targetAdminId");
      return { ...payload, permissions: payload.permissions === undefined ? null : payload.permissions };
    },
    target(payload) {
      return payload.targetAdminId;
    },
    execute({ tx, payload, actor, site, req }) {
      return assignRole({
        adminId: payload.targetAdminId,
        siteId: site.id,
        siteCode: site.code,
        role: payload.role,
        permissions: payload.permissions,
        reason: payload.reason,
        actor,
        req,
        tx,
      });
    },
  },
  "admin.role.permissions.update": {
    permission: "admin.roles.update",
    requireApproval: true,
    sanitize(input) {
      return withTarget(rolePermissions, input, "role");
    },
    target(payload) {
      return payload.role;
    },
    execute({ tx, payload, actor, site, req }) {
      return updateRolePermissions({
        role: payload.role,
        permissions: payload.permissions,
        reason: payload.reason,
        actor,
        req,
        siteId: site.id,
        siteCode: site.code,
        tx,
      });
    },
  },
  "admin.schedule.update": {
    permission: "admin.schedule.update",
    requireApproval: false,
    sanitize(input) {
      return withTarget(workSchedule, input, "targetAdminId");
    },
    target(payload) {
      return payload.targetAdminId;
    },
    execute({ tx, payload, actor, site, req }) {
      const { targetAdminId, ...data } = payload;
      return updateAdminWorkSchedule(actor, targetAdminId, data, { siteId: site.id, req, tx });
    },
  },
  "admin.schedule.override.enable": {
    permission: "admin.schedule.override",
    requireApproval: true,
    sanitize(input) {
      return withTarget(overrideEnable, input, "targetAdminId");
    },
    target(payload) {
      return payload.targetAdminId;
    },
    execute({ tx, payload, actor, site, req }) {
      return enableEmergencyOverride(
        actor,
        payload.targetAdminId,
        payload.expiresAt,
        payload.reason,
        { siteId: site.id, req, tx }
      );
    },
  },
  "admin.schedule.override.disable": {
    permission: "admin.schedule.override",
    requireApproval: true,
    sanitize(input) {
      return withTarget(governedReason, input, "targetAdminId");
    },
    target(payload) {
      return payload.targetAdminId;
    },
    execute({ tx, payload, actor, site, req }) {
      return disableEmergencyOverride(actor, payload.targetAdminId, payload.reason, {
        siteId: site.id,
        req,
        tx,
      });
    },
  },
  "admin.member.block": {
    permission: "members.update",
    requireApproval: true,
    sanitize(input) {
      return withTarget(governedReason, input, "memberId");
    },
    target(payload) {
      return payload.memberId;
    },
    execute({ tx, payload, actor, site, req }) {
      return memberService.setBlocked({
        id: payload.memberId,
        blocked: true,
        admin: actor,
        req,
        siteId: site.id,
        tx,
      });
    },
  },
  "admin.member.unblock": {
    permission: "members.update",
    requireApproval: true,
    sanitize(input) {
      return withTarget(governedReason, input, "memberId");
    },
    target(payload) {
      return payload.memberId;
    },
    execute({ tx, payload, actor, site, req }) {
      return memberService.setBlocked({
        id: payload.memberId,
        blocked: false,
        admin: actor,
        req,
        siteId: site.id,
        tx,
      });
    },
  },
  "admin.site.settings.update": {
    permission: "settings.website.update",
    requireApproval: false,
    sanitize({ body }) {
      return siteSettings.parse(body);
    },
    target(_payload, site) {
      return site.id;
    },
    execute(context) {
      return updateSiteRecord({
        ...context,
        model: "siteSetting",
        action: "site.settings.update",
        targetType: "site_setting",
      });
    },
  },
  "admin.site.theme.update": {
    permission: "settings.website.update",
    requireApproval: false,
    sanitize({ body }) {
      return siteTheme.parse(body);
    },
    target(_payload, site) {
      return site.id;
    },
    execute(context) {
      return updateSiteRecord({
        ...context,
        model: "siteTheme",
        action: "site.theme.update",
        targetType: "site_theme",
      });
    },
  },
});

function getGovernanceOperation(name) {
  return OPERATIONS[name] || null;
}

function sanitizeGovernancePayload(name, input) {
  const definition = getGovernanceOperation(name);
  if (!definition) {
    const err = new Error("Unsupported governed operation");
    err.status = 400;
    err.code = "ADMIN_GOVERNANCE_OPERATION_UNSUPPORTED";
    throw err;
  }
  return definition.sanitize(input);
}

module.exports = {
  OPERATIONS,
  getGovernanceOperation,
  sanitizeGovernancePayload,
};
