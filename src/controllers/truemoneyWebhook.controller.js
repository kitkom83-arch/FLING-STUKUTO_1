"use strict";

const { z } = require("zod");
const { success, fail } = require("../utils/response");
const prisma = require("../config/prisma");
const webhookService = require("../services/truemoneyWebhook.service");

// Resolve siteId from the :siteCode path param (webhook is unauthenticated;
// the site is identified by its code in the URL that TrueMoney was given).
async function resolveSite(siteCode) {
  if (!siteCode) return null;
  const site = await prisma.site.findFirst({ where: { code: String(siteCode).toUpperCase() }, select: { id: true } });
  return site ? site.id : null;
}

// Public: TrueMoney posts { message: "<jwt>" } here. We verify + reconcile.
// Always return 200 on a handled event (even "no match") so TrueMoney does not
// retry storms; return 4xx only on bad signature / config so issues surface.
async function receive(req, res) {
  const siteId = await resolveSite(req.params.siteCode);
  if (!siteId) return fail(res, "Unknown site", 404);
  try {
    const result = await webhookService.handleWebhook(siteId, req.body || {});
    return success(res, result);
  } catch (err) {
    return fail(res, err.message, err.statusCode || 400, err.reason ? { reason: err.reason } : {});
  }
}

// Member: declare a TrueMoney webhook transfer + attempt immediate match.
const declareSchema = z.object({ amount: z.union([z.string(), z.number()]) });
async function declare(req, res) {
  const data = declareSchema.parse(req.body);
  const result = await webhookService.declareAndReconcile({
    userId: req.user.id,
    siteId: req.siteId,
    amount: data.amount,
  });
  return success(res, result, result.credited ? 201 : 202);
}

// Member: redeem a TrueMoney gift voucher (ซองของขวัญ) link -> credit wallet.
const redeemSchema = z.object({ voucher: z.string().min(1) });
async function redeemGift(req, res) {
  const data = redeemSchema.parse(req.body);
  const result = await webhookService.redeemVoucher({
    userId: req.user.id,
    siteId: req.siteId,
    voucherInput: data.voucher,
  });
  return success(res, result, 201);
}

module.exports = { receive, declare, redeemGift };
