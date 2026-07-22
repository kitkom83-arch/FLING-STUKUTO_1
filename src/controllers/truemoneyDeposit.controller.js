"use strict";

const { z } = require("zod");
const { success, fail } = require("../utils/response");
const truemoneyService = require("../services/truemoneyDeposit.service");
const authProviderService = require("../services/authProvider.service");
const env = require("../config/env");
const { pushMockIncoming } = require("../adapters/truemoney");

const declareSchema = z.object({ amount: z.union([z.string(), z.number()]) });

// Member: declare a TrueMoney transfer + attempt immediate reconciliation.
async function declare(req, res) {
  const data = declareSchema.parse(req.body);
  const result = await truemoneyService.declareAndReconcile({
    userId: req.user.id,
    siteId: req.siteId,
    amount: data.amount,
  });
  return success(res, result, result.credited ? 201 : 202);
}

// Member/admin: retry reconcile for an existing deposit.
const reconcileSchema = z.object({ deposit_id: z.string().min(1) });
async function reconcile(req, res) {
  const data = reconcileSchema.parse(req.body);
  const result = await truemoneyService.reconcileDeposit({
    depositId: data.deposit_id,
    userId: req.user ? req.user.id : req.body.user_id,
    siteId: req.siteId,
  });
  return success(res, result, result.credited ? 200 : 202);
}

// Admin: batch reconcile all pending TrueMoney deposits ("reconcile now").
async function reconcileAll(req, res) {
  const result = await truemoneyService.reconcilePending({ siteId: req.siteId, max: 100 });
  return success(res, result);
}

// Internal (mock only): inject a fake incoming transfer so the reconciliation
// flow can be tested end-to-end without a real wallet. Refuses in live mode.
const ingestSchema = z.object({
  mobile: z.string().optional(),
  amount: z.union([z.string(), z.number()]),
  reference: z.string().optional(),
  sender_name: z.string().optional(),
  sender_mobile: z.string().optional(),
  datetime: z.string().optional(),
});
async function mockIngest(req, res) {
  const runtime = String(env.truemoney && env.truemoney.mode ? env.truemoney.mode : (process.env.TRUEMONEY_MODE || "mock")).toLowerCase();
  if (runtime === "live") return fail(res, "mock ingest is disabled in live mode", 400);
  const data = ingestSchema.parse(req.body);
  // Use the tenant's configured mobile so the mock inbox key matches the adapter.
  let mobile = data.mobile;
  if (!mobile) {
    try {
      const cfg = await authProviderService.getConfig(req.siteId, "truemoney");
      mobile = cfg.publicConfig && cfg.publicConfig.mobile;
    } catch (_e) { /* ignore */ }
  }
  const row = pushMockIncoming(mobile || "default", {
    amount: data.amount,
    reference: data.reference,
    senderName: data.sender_name,
    senderMobile: data.sender_mobile,
    datetime: data.datetime,
  });
  return success(res, { ingested: true, transfer: row });
}

module.exports = { declare, reconcile, reconcileAll, mockIngest };
