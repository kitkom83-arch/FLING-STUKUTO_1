"use strict";

const crypto = require("crypto");
const { OROPLAY_EVIDENCE_KINDS } = require("../game-provider-oroplay/oroplayTransferPersistence.constants");
const { lockOrder, resolveSqlTag } = require("./oroplayPersistenceTransaction");

const SAFE_CODE = /^[A-Za-z][A-Za-z0-9_.:-]{0,63}$/;
const SAFE_REFERENCE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const SHA256 = /^[a-f0-9]{64}$/;
const FORBIDDEN_SHAPE = /(authorization|bearer\s|credential|password|secret|token|header|https?:\/\/|cookie|set-cookie|raw[_ -]?payload)/i;
const FORBIDDEN_SECRET_VALUE = /(?:^|[^a-z])(api[_-]?key|private[_-]?key|access[_-]?key|client[_-]?secret|session[_-]?id)(?:[^a-z]|$)/i;

function hasForbiddenValue(value) {
  return FORBIDDEN_SHAPE.test(value)
    || FORBIDDEN_SECRET_VALUE.test(value)
    || /[\u0000-\u001f\u007f]/.test(value);
}

function sha256(value) {
  return crypto.createHash("sha256").update(String(value), "utf8").digest("hex");
}

function optionalCode(name, value) {
  if (value == null) return null;
  if (typeof value !== "string" || !SAFE_CODE.test(value) || hasForbiddenValue(value)) {
    throw new Error(`${name} is invalid.`);
  }
  return value;
}

function optionalReference(name, value) {
  if (value == null) return null;
  if (typeof value !== "string" || !SAFE_REFERENCE.test(value) || hasForbiddenValue(value)) {
    throw new Error(`${name} is invalid.`);
  }
  return value;
}

function optionalHash(name, value) {
  if (value == null) return null;
  if (typeof value !== "string" || !SHA256.test(value)) throw new Error(`${name} must be a SHA-256 digest.`);
  return value;
}

function sanitizeSummary(value) {
  if (value == null) return null;
  if (typeof value !== "string") throw new Error("evidence summary must be a string.");
  const summary = value;
  if (!summary || summary.length > 256 || hasForbiddenValue(summary)) {
    throw new Error("evidence summary is invalid or sensitive.");
  }
  return summary;
}

function sanitizeEvidence(input) {
  if (!input || Object.getPrototypeOf(input) !== Object.prototype) throw new Error("evidence must be a plain object.");
  if (typeof input.kind !== "string" || !OROPLAY_EVIDENCE_KINDS.includes(input.kind)) {
    throw new Error("unsupported evidence kind.");
  }
  if (input.httpStatus != null && (!Number.isSafeInteger(input.httpStatus) || input.httpStatus < 100 || input.httpStatus > 599)) {
    throw new Error("evidence httpStatus is invalid.");
  }
  if (input.duplicateCount != null && (!Number.isSafeInteger(input.duplicateCount) || input.duplicateCount < 0 || input.duplicateCount > 100)) {
    throw new Error("evidence duplicateCount is invalid.");
  }
  const allowed = new Set([
    "kind", "statusCode", "httpStatus", "providerReference", "requestHash", "responseHash",
    "errorClass", "summary", "classification", "sourceCode", "correlationHash", "duplicateCount",
  ]);
  for (const key of Object.keys(input)) {
    if (!allowed.has(key) || FORBIDDEN_SHAPE.test(key)) throw new Error(`evidence field ${key} is not allowed.`);
  }
  const projection = {
    kind: input.kind,
    statusCode: optionalCode("statusCode", input.statusCode),
    httpStatus: input.httpStatus == null ? null : input.httpStatus,
    providerReference: optionalReference("providerReference", input.providerReference),
    requestHash: optionalHash("requestHash", input.requestHash),
    responseHash: optionalHash("responseHash", input.responseHash),
    errorClass: optionalCode("errorClass", input.errorClass),
    summary: sanitizeSummary(input.summary),
    classification: optionalCode("classification", input.classification),
    sourceCode: optionalCode("sourceCode", input.sourceCode),
    correlationHash: optionalHash("correlationHash", input.correlationHash),
    duplicateCount: input.duplicateCount == null ? null : input.duplicateCount,
  };
  return Object.freeze(projection);
}

async function appendExecutionEvidence(tx, { order, attemptId = null, ...input }) {
  if (!order || !order.id || !order.siteId || !order.userId) {
    throw new Error("locked evidence order identity is required.");
  }
  const latest = await tx.oroplayExecutionEvidence.findFirst({
    where: { orderId: order.id },
    orderBy: { sequence: "desc" },
  });
  const sequence = latest ? latest.sequence + 1 : 1;
  return tx.oroplayExecutionEvidence.create({
    data: {
      siteId: order.siteId,
      userId: order.userId,
      orderId: order.id,
      attemptId,
      sequence,
      ...sanitizeEvidence(input),
    },
  });
}

function createOroplayExecutionEvidenceService(prisma, options = {}) {
  if (!prisma) throw new Error("prisma is required.");
  const sql = resolveSqlTag(options.sql);
  return Object.freeze({
    async appendExecutionEvidence({ orderId, attemptId = null, ...input }) {
      if (!orderId) throw new Error("evidence order identity is required.");
      return prisma.$transaction(async (tx) => {
        const order = await lockOrder(tx, sql, orderId);
        return appendExecutionEvidence(tx, { order, attemptId, ...input });
      });
    },
  });
}

module.exports = {
  appendExecutionEvidence,
  createOroplayExecutionEvidenceService,
  sanitizeEvidence,
  sanitizeExecutionSummary: sanitizeSummary,
  hashEvidenceValue: sha256,
};
