const prisma = require("../config/prisma");
const {
  assertIdempotentReplay,
  assertTrustedCallbackEvidence,
} = require("./moneyLedgerInvariant.service");

function callbackError(message, code, statusCode = 409) {
  const error = new Error(message);
  error.code = code;
  error.statusCode = statusCode;
  return error;
}

function sanitizeResult(result) {
  if (!result || typeof result !== "object" || Array.isArray(result)) {
    throw callbackError("Callback result must be an object", "CALLBACK_RESULT_INVALID", 500);
  }
  const sanitized = {};
  for (const key of ["outcome", "transactionId", "status"]) {
    const value = result[key];
    if (value !== undefined && value !== null) {
      if (typeof value !== "string" || value.length > 128) {
        throw callbackError("Callback result contains an invalid value", "CALLBACK_RESULT_INVALID", 500);
      }
      sanitized[key] = value;
    }
  }
  if (!sanitized.outcome) {
    throw callbackError("Callback result outcome is required", "CALLBACK_RESULT_INVALID", 500);
  }
  return Object.freeze(sanitized);
}

function receiptKey(siteId, evidence) {
  return {
    siteId_providerCode_eventId: {
      siteId,
      providerCode: evidence.providerCode,
      eventId: evidence.eventId,
    },
  };
}

function isCallbackClaimConflict(error) {
  if (!error || error.code !== "P2002") return false;
  const target = error.meta?.target;
  if (Array.isArray(target)) {
    const normalized = target.map((value) => String(value).toLowerCase());
    return ["siteid", "providercode", "eventid"].every((field) => normalized.includes(field));
  }
  if (typeof target === "string") {
    const normalized = target.toLowerCase();
    return (
      normalized.includes("siteid") &&
      normalized.includes("providercode") &&
      normalized.includes("eventid")
    );
  }
  return false;
}

function replayResult(receipt, evidence) {
  assertIdempotentReplay(receipt.payloadHash, evidence.payloadHash);
  if (receipt.status === "processing") {
    throw callbackError("Callback event is already being processed", "CALLBACK_IN_PROGRESS");
  }
  if (receipt.status !== "completed") {
    throw callbackError("Callback event is in an invalid terminal state", "CALLBACK_STATE_INVALID");
  }
  return Object.freeze({ replayed: true, result: receipt.result });
}

async function processVerifiedFinancialCallback(
  { siteId, evidence: rawEvidence, execute },
  client = prisma
) {
  if (typeof siteId !== "string" || !siteId) {
    throw callbackError("Callback site is required", "CALLBACK_SITE_REQUIRED", 400);
  }
  if (typeof execute !== "function") {
    throw callbackError("Callback operation is not configured", "CALLBACK_OPERATION_REQUIRED", 503);
  }
  const evidence = assertTrustedCallbackEvidence(rawEvidence);

  try {
    return await client.$transaction(async (tx) => {
      const existing = await tx.financialCallbackReceipt.findUnique({
        where: receiptKey(siteId, evidence),
      });
      if (existing) return replayResult(existing, evidence);

      const receipt = await tx.financialCallbackReceipt.create({
        data: {
          siteId,
          providerCode: evidence.providerCode,
          eventId: evidence.eventId,
          payloadHash: evidence.payloadHash,
        },
      });

      const result = sanitizeResult(await execute({ tx, siteId, evidence }));
      const claimed = await tx.financialCallbackReceipt.updateMany({
        where: { id: receipt.id, status: "processing" },
        data: { status: "completed", result, completedAt: new Date() },
      });
      if (claimed.count !== 1) {
        throw callbackError("Callback receipt claim was lost", "CALLBACK_CLAIM_LOST");
      }
      return Object.freeze({ replayed: false, result });
    });
  } catch (error) {
    if (!isCallbackClaimConflict(error)) throw error;
    const raced = await client.financialCallbackReceipt.findUnique({
      where: receiptKey(siteId, evidence),
    });
    if (!raced) {
      throw callbackError("Callback event must be retried", "CALLBACK_CONCURRENT_CLAIM");
    }
    return replayResult(raced, evidence);
  }
}

module.exports = {
  sanitizeResult,
  processVerifiedFinancialCallback,
};
