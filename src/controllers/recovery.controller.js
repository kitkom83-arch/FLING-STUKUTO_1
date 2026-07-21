"use strict";

const { z } = require("zod");
const { success, fail } = require("../utils/response");
const recoveryService = require("../services/recovery.service");
const authEventLog = require("../services/authEventLog.service");

const startSchema = z.object({ identifier: z.string().min(1) });
const resetSchema = z.object({
  userId: z.string().min(1),
  token: z.string().min(1),
  newPassword: z.string().min(6),
});

function clientIp(req) {
  return (req.headers["x-forwarded-for"] || "").split(",")[0].trim() || req.ip || null;
}

async function startTelegram(req, res) {
  const parsed = startSchema.safeParse(req.body);
  if (!parsed.success) return fail(res, "Invalid payload", 422, { issues: parsed.error.issues });
  try {
    const result = await recoveryService.startTelegramRecovery({ siteId: req.siteId, identifier: parsed.data.identifier });
    await authEventLog.record({
      siteId: req.siteId, event: "recovery_start", status: "success", provider: "telegram", ip: clientIp(req),
    });
    return success(res, result);
  } catch (err) {
    return fail(res, err.message, err.statusCode || 400, { code: err.code });
  }
}

async function resetPassword(req, res) {
  const parsed = resetSchema.safeParse(req.body);
  if (!parsed.success) return fail(res, "Invalid payload", 422, { issues: parsed.error.issues });
  try {
    const result = await recoveryService.resetPassword({
      siteId: req.siteId,
      userId: parsed.data.userId,
      token: parsed.data.token,
      newPassword: parsed.data.newPassword,
    });
    await authEventLog.record({
      siteId: req.siteId, event: "recovery_reset", status: "success", provider: "telegram", ip: clientIp(req),
    });
    return success(res, result);
  } catch (err) {
    await authEventLog.record({
      siteId: req.siteId, event: "recovery_reset", status: "fail", provider: "telegram",
      detail: err.code, ip: clientIp(req),
    });
    return fail(res, err.message, err.statusCode || 400, { code: err.code });
  }
}

module.exports = { startTelegram, resetPassword };
