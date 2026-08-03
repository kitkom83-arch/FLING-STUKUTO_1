const { z } = require("zod");
const { success } = require("../utils/response");
const depositService = require("../services/deposit.service");
const slipDepositService = require("../services/slipDeposit.service");
const promptpayService = require("../services/promptpayDeposit.service");
const { assertSiteNotSeniorLocked } = require("../middleware/seniorLock");

// Slip auto-deposit: create a deposit + verify its slip in one call, OR verify
// a slip against an existing pending deposit. One of payload/image/url required.
const slipInputSchema = z.object({
  payload: z.string().optional(), // QR string on the slip
  image: z.string().optional(),   // base64 image
  url: z.string().url().optional(),
}).refine((v) => v.payload || v.image || v.url, { message: "ต้องแนบสลิป (payload/image/url)" });

const slipCreateSchema = z.object({
  amount: z.union([z.string(), z.number()]),
  bank_account_id: z.string().optional(),
  slip: slipInputSchema,
});

const slipVerifySchema = z.object({
  deposit_id: z.string().min(1),
  slip: slipInputSchema,
});

const createSchema = z.object({
  amount: z.union([z.string(), z.number()]),
  channel: z.string().min(1),
  bank_account_id: z.string().optional(),
  promotion_id: z.string().optional(),
  slip_file_url: z.string().optional(),
  note: z.string().optional(),
});

const rejectSchema = z.object({
  reject_reason: z.string().min(1),
});

// Approving a deposit now REQUIRES a reason/note so the audit trail records why.
const approveSchema = z.object({
  note: z.string().trim().min(1, "กรุณากรอกเหตุผล").optional(),
  reason: z.string().trim().min(1, "กรุณากรอกเหตุผล").optional(),
}).refine((d) => Boolean((d.note && d.note.trim()) || (d.reason && d.reason.trim())), {
  message: "กรุณากรอกเหตุผล",
  path: ["note"],
});

async function create(req, res) {
  assertSiteNotSeniorLocked(req);
  const data = createSchema.parse(req.body);
  return success(res, await depositService.createDeposit(req.user.id, req.siteId, data), 201);
}

// ---- PromptPay QR deposit (no-gateway) ----
const promptpayCreateSchema = z.object({
  amount: z.union([z.string(), z.number()]),
  bank_account_id: z.string().optional().nullable(),
});
async function promptpayCreate(req, res) {
  assertSiteNotSeniorLocked(req);
  const data = promptpayCreateSchema.parse(req.body);
  return success(res, await promptpayService.createQrDeposit(req.user.id, req.siteId, { amount: data.amount, bankAccountId: data.bank_account_id || null }), 201);
}
async function promptpayStatus(req, res) {
  return success(res, await promptpayService.getMyQrStatus(req.user.id, req.siteId));
}
async function promptpayCancel(req, res) {
  const cancelled = await promptpayService.cancelMyPendingQr(req.user.id, req.siteId);
  return success(res, { cancelled });
}

async function listMine(req, res) {
  return success(res, await depositService.listUserDeposits(req.user.id, req.siteId));
}

async function listAdmin(req, res) {
  return success(res, await depositService.listDeposits(req.query, req.siteId));
}

// Admin ops: deposit stats grouped by status (for the auto-deposit dashboard).
async function statsAdmin(req, res) {
  return success(res, await depositService.depositStats(req.siteId, req.query));
}

// Admin ops: re-run reconciliation for a stuck auto-deposit (channel-aware).
async function reconcileAdmin(req, res) {
  return success(res, await depositService.reconcileDepositById({
    id: req.params.id, siteId: req.siteId, admin: req.admin, req,
  }));
}

async function approve(req, res) {
  const data = approveSchema.parse(req.body);
  return success(
    res,
    await depositService.approveDeposit({
      id: req.params.id,
      admin: req.admin,
      req,
      note: data.note || data.reason,
      siteId: req.siteId,
    })
  );
}

async function reject(req, res) {
  const data = rejectSchema.parse(req.body);
  return success(
    res,
    await depositService.rejectDeposit({
      id: req.params.id,
      rejectReason: data.reject_reason,
      admin: req.admin,
      req,
      siteId: req.siteId,
    })
  );
}

// Member: create a deposit and immediately verify the attached slip. Auto-
// credits on success; holds for manual review (no credit) on any guard failure.
async function slipCreateAndVerify(req, res) {
  const data = slipCreateSchema.parse(req.body);
  const result = await slipDepositService.createAndVerify({
    userId: req.user.id,
    siteId: req.siteId,
    amount: data.amount,
    bankAccountId: data.bank_account_id || null,
    slip: data.slip,
  });
  return success(res, result, result.credited ? 201 : 202);
}

// Member: verify a slip against an existing pending deposit.
async function slipVerifyExisting(req, res) {
  const data = slipVerifySchema.parse(req.body);
  const result = await slipDepositService.verifyAndCredit({
    depositId: data.deposit_id,
    userId: req.user.id,
    siteId: req.siteId,
    slip: data.slip,
  });
  return success(res, result, result.credited ? 200 : 202);
}

// ---- Admin: PromptPay config (IDs + timer) ----
const promptpayConfigSchema = z.object({
  enabled: z.boolean().optional(),
  merchantName: z.string().max(60).optional().nullable(),
  note: z.string().max(300).optional().nullable(),
  timerSeconds: z.coerce.number().min(30).max(7200).optional(),
  ids: z.array(z.object({ id: z.string().max(30), label: z.string().max(60).optional().nullable() })).optional(),
});
async function promptpayConfigGet(req, res) {
  return success(res, await promptpayService.getConfig(req.siteId));
}
async function promptpayConfigSave(req, res) {
  const data = promptpayConfigSchema.parse(req.body || {});
  return success(res, await promptpayService.saveConfig(req.siteId, data));
}

module.exports = {
  create,
  listMine,
  listAdmin,
  statsAdmin,
  reconcileAdmin,
  approve,
  reject,
  slipCreateAndVerify,
  slipVerifyExisting,
  promptpayCreate,
  promptpayStatus,
  promptpayCancel,
  promptpayConfigGet,
  promptpayConfigSave,
};
