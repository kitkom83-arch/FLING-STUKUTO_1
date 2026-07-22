"use strict";

const { z } = require("zod");
const { success, fail } = require("../utils/response");
const prisma = require("../config/prisma");
const omiseService = require("../services/omiseDeposit.service");
const env = require("../config/env");
const { MockOmiseAdapter } = require("../adapters/omise/OmiseAdapter");

async function resolveSite(siteCode) {
  if (!siteCode) return null;
  const site = await prisma.site.findFirst({ where: { code: String(siteCode).toUpperCase() }, select: { id: true } });
  return site ? site.id : null;
}

// Member: create a PromptPay charge and return the QR image + charge id.
const createSchema = z.object({ amount: z.union([z.string(), z.number()]) });
async function createCharge(req, res) {
  const data = createSchema.parse(req.body);
  const result = await omiseService.createCharge({ userId: req.user.id, siteId: req.siteId, amount: data.amount });
  return success(res, result, 201);
}

// Member: poll a pending deposit's charge (fallback if webhook is delayed).
const pollSchema = z.object({ deposit_id: z.string().min(1) });
async function poll(req, res) {
  const data = pollSchema.parse(req.body);
  const result = await omiseService.pollDeposit({ depositId: data.deposit_id, userId: req.user.id, siteId: req.siteId });
  return success(res, result, result.credited ? 200 : 202);
}

// Public: Omise posts webhook events here. We only act on charge.complete and
// always re-retrieve the charge before crediting. Return 200 on handled events.
async function webhook(req, res) {
  const siteId = await resolveSite(req.params.siteCode);
  if (!siteId) return fail(res, "Unknown site", 404);
  try {
    const result = await omiseService.handleWebhook(siteId, req.body || {});
    return success(res, result);
  } catch (err) {
    return fail(res, err.message, err.statusCode || 400);
  }
}

// Internal (mock only): mark a mock Omise charge as successful/failed so the
// webhook/poll flow can be tested end-to-end without real payment.
const mockSchema = z.object({ charge_id: z.string().min(1), status: z.enum(["successful", "failed", "expired"]).optional(), failure_code: z.string().optional() });
async function mockMarkCharge(req, res) {
  const runtime = String(process.env.OMISE_MODE || (env.omise && env.omise.mode) || "mock").toLowerCase();
  if (runtime === "live") return fail(res, "mock endpoint disabled in live mode", 400);
  const data = mockSchema.parse(req.body);
  const adapter = new MockOmiseAdapter();
  const c = adapter._setStatus(data.charge_id, data.status || "successful", data.failure_code);
  if (!c) return fail(res, "mock charge not found", 404);
  return success(res, { chargeId: data.charge_id, status: c.status });
}

module.exports = { createCharge, poll, webhook, mockMarkCharge };
