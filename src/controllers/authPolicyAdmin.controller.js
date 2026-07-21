"use strict";

const { z } = require("zod");
const { success, fail } = require("../utils/response");
const authPolicyService = require("../services/authPolicy.service");
const { logAdminAction } = require("../services/adminLog.service");

const updateSchema = z.object({
  phoneSignupEnabled: z.boolean().optional(),
  signupOtpMode: z.enum(["REQUIRED", "DISABLED"]).optional(),
  phoneLoginMode: z.enum(["PASSWORD", "OTP", "PASSWORD_OR_OTP"]).optional(),
  otpProvider: z.string().optional(),
  otpEnvironment: z.enum(["test", "live"]).optional(),
  googleEnabled: z.boolean().optional(),
  lineEnabled: z.boolean().optional(),
  telegramEnabled: z.boolean().optional(),
  profileCompletionRequired: z.boolean().optional(),
  reason: z.string().trim().max(300).optional(),
});

async function getPolicy(req, res) {
  return success(res, await authPolicyService.getPolicy(req.siteId));
}

async function updatePolicy(req, res) {
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) {
    return fail(res, "Invalid auth policy payload", 422, { issues: parsed.error.issues });
  }
  const { reason, ...patch } = parsed.data;

  const before = await authPolicyService.getPolicy(req.siteId);
  const after = await authPolicyService.setPolicy(req.siteId, patch);

  await logAdminAction({
    admin: req.admin,
    action: "auth.policy.update",
    targetType: "tenant_auth_policy",
    targetId: req.siteId,
    siteId: req.siteId,
    before,
    after,
    reason,
  });

  return success(res, after);
}

module.exports = { getPolicy, updatePolicy };
