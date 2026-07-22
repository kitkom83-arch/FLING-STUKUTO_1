"use strict";

const { z } = require("zod");
const { success, fail } = require("../utils/response");
const authProviderService = require("../services/authProvider.service");
const { logAdminAction } = require("../services/adminLog.service");

const configSchema = z.object({
  environment: z.enum(["test", "live"]).optional(),
  publicConfig: z.record(z.any()).optional(),
  reason: z.string().trim().max(300).optional(),
});

// The secret is accepted only in the request body of the dedicated secret
// endpoint and is NEVER echoed back. It is encrypted at rest.
const secretSchema = z.object({
  secret: z.string().min(1),
  reason: z.string().trim().max(300).optional(),
});

async function list(req, res) {
  return success(res, await authProviderService.listConfigs(req.siteId));
}

async function getOne(req, res) {
  try {
    return success(res, await authProviderService.getConfig(req.siteId, req.params.provider));
  } catch (err) {
    return fail(res, err.message, err.statusCode || 400);
  }
}

async function update(req, res) {
  const parsed = configSchema.safeParse(req.body);
  if (!parsed.success) return fail(res, "Invalid provider config payload", 422, { issues: parsed.error.issues });
  const { reason, ...patch } = parsed.data;
  try {
    const before = await authProviderService.getConfig(req.siteId, req.params.provider);
    const after = await authProviderService.setConfig(req.siteId, req.params.provider, patch);
    await logAdminAction({
      admin: req.admin, action: "auth.provider.config.update", targetType: "auth_provider_config",
      targetId: `${req.siteId}:${req.params.provider}`, siteId: req.siteId, before, after, reason,
    });
    return success(res, after);
  } catch (err) {
    return fail(res, err.message, err.statusCode || 400);
  }
}

async function setSecret(req, res) {
  const parsed = secretSchema.safeParse(req.body);
  if (!parsed.success) return fail(res, "Invalid secret payload", 422, { issues: parsed.error.issues });
  try {
    const after = await authProviderService.setSecret(
      req.siteId, req.params.provider, parsed.data.secret, req.admin && req.admin.id
    );
    // Audit records only that a secret was set — NEVER the secret value.
    await logAdminAction({
      admin: req.admin, action: "auth.provider.secret.set", targetType: "auth_provider_secret",
      targetId: `${req.siteId}:${req.params.provider}`, siteId: req.siteId,
      after: { hasSecret: after.hasSecret, secretHint: after.secretHint }, reason: parsed.data.reason,
    });
    return success(res, after);
  } catch (err) {
    return fail(res, err.message, err.statusCode || 400);
  }
}

// Connection test. Real per-provider tests are added when the provider adapter
// is implemented; for now we validate required fields + presence of a secret so
// the lifecycle (TESTED -> ACTIVE) can be exercised.
async function test(req, res) {
  const provider = String(req.params.provider || "").toLowerCase();
  try {
    const cfg = await authProviderService.getConfig(req.siteId, provider);
    const pub = cfg.publicConfig || {};
    let pass = true;
    let error = null;

    if (provider === "telegram") {
      if (!pub.botUsername || !pub.clientId || !pub.callbackUrl) { pass = false; error = "ต้องกรอก botUsername, clientId, callbackUrl"; }
      else if (!cfg.hasSecret) { pass = false; error = "ยังไม่ได้ตั้งค่า Bot Token / Client Secret"; }
    } else if (provider === "line") {
      if (!pub.channelId || !pub.callbackUrl) { pass = false; error = "ต้องกรอก Channel ID และ Callback URL"; }
      else if (!cfg.hasSecret) { pass = false; error = "ยังไม่ได้ตั้งค่า Channel Secret"; }
    } else if (provider === "easyslip") {
      // Slip verification only needs the API key; apiBaseUrl/receiverAccounts are optional.
      if (!cfg.hasSecret) { pass = false; error = "ยังไม่ได้ตั้งค่า EasySlip API Key"; }
    } else if (provider === "slipok") {
      if (!pub.branchId) { pass = false; error = "ต้องกรอก Branch ID"; }
      else if (!cfg.hasSecret) { pass = false; error = "ยังไม่ได้ตั้งค่า SlipOK API Key"; }
    } else if (provider === "truemoney") {
      if (!pub.keyId || !pub.mobile || !pub.tmnId || !pub.loginToken) { pass = false; error = "ต้องกรอก Key ID, เบอร์ Wallet, tmn_id, login_token"; }
      else if (!cfg.hasSecret) { pass = false; error = "ยังไม่ได้ตั้งค่า PIN 6 หลัก"; }
    } else if (provider === "truemoney_webhook") {
      if (!cfg.hasSecret) { pass = false; error = "ยังไม่ได้ตั้งค่า Webhook Secret"; }
    } else if (provider === "omise") {
      if (!cfg.hasSecret) { pass = false; error = "ยังไม่ได้ตั้งค่า Omise Secret Key"; }
    } else if (!Object.keys(pub).length) {
      pass = false; error = "ยังไม่ได้กรอกค่าตั้ง";
    }

    const after = await authProviderService.markTested(req.siteId, provider, { pass, error });
    await logAdminAction({
      admin: req.admin, action: "auth.provider.test", targetType: "auth_provider_config",
      targetId: `${req.siteId}:${provider}`, siteId: req.siteId,
      after: { lastTestStatus: after.lastTestStatus }, reason: error || undefined,
    });
    return success(res, after);
  } catch (err) {
    return fail(res, err.message, err.statusCode || 400);
  }
}

async function activate(req, res) {
  try {
    const after = await authProviderService.activate(req.siteId, req.params.provider);
    await logAdminAction({
      admin: req.admin, action: "auth.provider.activate", targetType: "auth_provider_config",
      targetId: `${req.siteId}:${req.params.provider}`, siteId: req.siteId, after,
    });
    return success(res, after);
  } catch (err) {
    return fail(res, err.message, err.statusCode || 400);
  }
}

async function setStatus(req, res) {
  const status = String(req.body && req.body.status || "");
  try {
    const after = await authProviderService.setStatus(req.siteId, req.params.provider, status);
    await logAdminAction({
      admin: req.admin, action: "auth.provider.status", targetType: "auth_provider_config",
      targetId: `${req.siteId}:${req.params.provider}`, siteId: req.siteId, after,
    });
    return success(res, after);
  } catch (err) {
    return fail(res, err.message, err.statusCode || 400);
  }
}

module.exports = { list, getOne, update, setSecret, test, activate, setStatus };
