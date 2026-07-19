const crypto = require("crypto");
const prisma = require("../config/prisma");
const { logAdminAction } = require("./adminLog.service");
const { adminHasPermission } = require("./adminPermission.service");
const {
  getGovernanceOperation,
  sanitizeGovernancePayload,
} = require("./adminGovernanceRegistry.service");

const GOVERNANCE_ACTIONS = Object.freeze({
  pending: "admin.governance.pending",
  completed: "admin.governance.completed",
  approved: "admin.governance.approved",
  rejected: "admin.governance.rejected",
});
const MFA_MAX_AGE_SECONDS = 15 * 60;

function governanceError(message, status, code, details = null) {
  const err = new Error(message);
  err.status = status;
  err.code = code;
  if (details) err.details = details;
  return err;
}

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") {
    return Object.keys(value)
      .sort()
      .reduce((result, key) => {
        result[key] = stableValue(value[key]);
        return result;
      }, {});
  }
  return value;
}

function requestHash({ operation, siteId, targetId, body, makerAdminId }) {
  return crypto
    .createHash("sha256")
    .update(JSON.stringify(stableValue({ operation, siteId, targetId, body, makerAdminId })))
    .digest("hex");
}

function validateRecentMfa(req) {
  const claims = req.adminToken || {};
  const methods = Array.isArray(claims.amr) ? claims.amr.map((item) => String(item).toLowerCase()) : [];
  const mfaAt = Number(claims.mfaAt || claims.auth_time || 0);
  const ageSeconds = Math.floor(Date.now() / 1000) - mfaAt;
  if (!methods.includes("mfa") || !Number.isFinite(mfaAt) || mfaAt <= 0 || ageSeconds > MFA_MAX_AGE_SECONDS) {
    throw governanceError("Recent MFA verification is required", 403, "ADMIN_MFA_REQUIRED");
  }
}

function normalizeReason(value) {
  const reason = typeof value === "string" ? value.trim() : "";
  if (!reason) throw governanceError("A non-empty reason is required", 400, "ADMIN_REASON_REQUIRED");
  return reason;
}

function normalizeIdempotencyKey(req) {
  const key = String((req.headers && req.headers["idempotency-key"]) || "").trim();
  if (!/^[A-Za-z0-9._:-]{8,128}$/.test(key)) {
    throw governanceError("A valid Idempotency-Key header is required", 400, "ADMIN_IDEMPOTENCY_KEY_REQUIRED");
  }
  return key;
}

function immutableJson(value) {
  if (value === undefined) return null;
  return JSON.parse(JSON.stringify(value));
}

function auditEntry(action, data, actor, req, metadata = {}) {
  return {
    action,
    actor,
    key: data.idempotencyKey,
    metadata: {
      operation: data.operation,
      targetId: data.targetId,
      requestHash: data.requestHash,
      reason: data.reason,
      makerAdminId: data.makerAdminId,
      ...metadata,
    },
    req,
    siteId: data.siteId,
  };
}

function createPrismaStore(client = prisma) {
  async function append(entry, tx = client) {
    return logAdminAction({
      tx,
      admin: entry.actor,
      action: entry.action,
      targetType: "admin_governance_request",
      targetId: entry.key,
      before: entry.metadata.before || null,
      after: entry.metadata.after || entry.metadata,
      metadata: entry.metadata,
      req: entry.req,
      siteId: entry.siteId,
    });
  }

  return {
    async find(siteId, idempotencyKey, tx = client) {
      return tx.adminGovernanceRequest.findUnique({
        where: { siteId_idempotencyKey: { siteId, idempotencyKey } },
      });
    },
    async getByIdForSite(id, siteId, tx = client) {
      return tx.adminGovernanceRequest.findFirst({ where: { id, siteId } });
    },
    async listPending(siteId, take = 100) {
      return client.adminGovernanceRequest.findMany({
        where: { siteId, status: "pending" },
        orderBy: { createdAt: "asc" },
        take,
      });
    },
    async create(data, pendingEntry = null) {
      return client.$transaction(async (tx) => {
        const created = await tx.adminGovernanceRequest.create({ data });
        if (pendingEntry) await append(pendingEntry, tx);
        return created;
      });
    },
    async transaction(work) {
      return client.$transaction(work);
    },
    async claim(id, approverAdminId, tx) {
      const claimed = await tx.adminGovernanceRequest.updateMany({
        where: { id, status: "pending" },
        data: {
          status: "executing",
          approverAdminId,
          executionStartedAt: new Date(),
        },
      });
      return claimed.count === 1;
    },
    async complete(id, result, decision, tx) {
      return tx.adminGovernanceRequest.update({
        where: { id },
        data: {
          status: "completed",
          result,
          approverAdminId: decision && decision.actorAdminId,
          decisionReason: decision && decision.reason,
          decisionCorrelationId: decision && decision.correlationId,
          decisionAt: decision ? new Date() : null,
          completedAt: new Date(),
        },
      });
    },
    async reject(id, decision, tx) {
      const rejected = await tx.adminGovernanceRequest.updateMany({
        where: { id, status: "pending" },
        data: {
          status: "rejected",
          approverAdminId: decision.actorAdminId,
          decisionReason: decision.reason,
          decisionCorrelationId: decision.correlationId,
          decisionAt: new Date(),
          rejectedAt: new Date(),
        },
      });
      return rejected.count === 1;
    },
    append,
  };
}

function isUniqueConflict(error) {
  return error && error.code === "P2002";
}

function assertMatchingRequest(record, hash) {
  if (record.requestHash !== hash) {
    throw governanceError(
      "Idempotency key was already used with a different request",
      409,
      "ADMIN_IDEMPOTENCY_CONFLICT"
    );
  }
}

function completedResponse(record, replayed = true) {
  return {
    requestId: record.id,
    status: "completed",
    replayed,
    result: immutableJson(record.result),
    idempotencyKey: record.idempotencyKey,
  };
}

function pendingResponse(record, replayed) {
  return {
    requestId: record.id,
    status: "pending_approval",
    replayed,
    operation: record.operation,
    idempotencyKey: record.idempotencyKey,
  };
}

function rejectedResponse(record, replayed = true) {
  return {
    requestId: record.id,
    status: "rejected",
    replayed,
    operation: record.operation,
    idempotencyKey: record.idempotencyKey,
    decisionReason: record.decisionReason,
  };
}

async function ensureRequest({ store, data, actor, req, requireApproval }) {
  let record = await store.find(data.siteId, data.idempotencyKey);
  if (record) return { record, created: false };
  const pendingEntry = requireApproval
    ? auditEntry(GOVERNANCE_ACTIONS.pending, data, actor, req, {
        status: "pending_approval",
        after: { status: "pending_approval", payload: data.actionPayload },
      })
    : null;
  try {
    record = await store.create(data, pendingEntry);
    return { record, created: true };
  } catch (error) {
    if (!isUniqueConflict(error)) throw error;
    record = await store.find(data.siteId, data.idempotencyKey);
    if (!record) throw error;
    return { record, created: false };
  }
}

async function executeGovernedWrite({
  req,
  operation,
  targetId,
  requireApproval,
  store = createPrismaStore(),
}) {
  requireAdminContext(req);
  validateRecentMfa(req);
  const reason = normalizeReason(req.body && req.body.reason);
  const idempotencyKey = normalizeIdempotencyKey(req);
  const definition = getGovernanceOperation(operation);
  if (!definition) {
    throw governanceError("Unsupported governed operation", 400, "ADMIN_GOVERNANCE_OPERATION_UNSUPPORTED");
  }
  const approvalRequired =
    requireApproval === undefined ? Boolean(definition.requireApproval) : requireApproval;
  const actionPayload = sanitizeGovernancePayload(operation, { targetId, body: req.body || {} });
  const hash = requestHash({
    operation,
    siteId: req.siteId,
    targetId,
    body: actionPayload,
    makerAdminId: req.admin.id,
  });
  const data = {
    siteId: req.siteId,
    idempotencyKey,
    requestHash: hash,
    operation,
    targetId: String(targetId),
    actionPayload,
    reason,
    status: "pending",
    makerAdminId: req.admin.id,
    correlationId: req.correlationId || null,
  };
  const ensured = await ensureRequest({
    store,
    data,
    actor: req.admin,
    req,
    requireApproval: approvalRequired,
  });
  assertMatchingRequest(ensured.record, hash);
  if (ensured.record.status === "completed") return completedResponse(ensured.record);
  if (ensured.record.status === "rejected") return rejectedResponse(ensured.record);
  if (approvalRequired) return pendingResponse(ensured.record, !ensured.created);

  return store.transaction(async (tx) => {
    const current = await store.find(req.siteId, idempotencyKey, tx);
    if (!current) throw governanceError("Governance request not found", 409, "ADMIN_GOVERNANCE_STATE_CONFLICT");
    assertMatchingRequest(current, hash);
    if (current.status === "completed") return completedResponse(current);
    const claimed = await store.claim(current.id, null, tx);
    if (!claimed) {
      const latest = await store.find(req.siteId, idempotencyKey, tx);
      if (latest && latest.status === "completed") return completedResponse(latest);
      throw governanceError("Governed write is already in progress", 409, "ADMIN_GOVERNANCE_IN_PROGRESS");
    }
    const result = immutableJson(
      await definition.execute({
        tx,
        payload: current.actionPayload,
        actor: req.admin,
        site: { id: req.siteId, code: req.siteCode },
        req,
      })
    );
    await store.append(
      auditEntry(GOVERNANCE_ACTIONS.completed, current, req.admin, req, {
        status: "completed",
        result,
      }),
      tx
    );
    const completed = await store.complete(current.id, result, null, tx);
    return completedResponse(completed, false);
  });
}

function serializeGovernanceRequest(record) {
  return {
    requestId: record.id,
    status: record.status === "pending" ? "pending_approval" : record.status,
    operation: record.operation,
    targetId: record.targetId,
    actionPayload: immutableJson(record.actionPayload),
    reason: record.reason,
    makerAdminId: record.makerAdminId,
    decidedByAdminId: record.approverAdminId,
    decisionReason: record.decisionReason,
    createdAt: record.createdAt,
    decidedAt: record.decisionAt,
    completedAt: record.completedAt,
    result: record.status === "completed" ? immutableJson(record.result) : undefined,
  };
}

async function requireOperationPermission(req, operation) {
  const definition = getGovernanceOperation(operation);
  if (!definition) {
    throw governanceError("Governance operation is no longer supported", 409, "ADMIN_GOVERNANCE_OPERATION_UNSUPPORTED");
  }
  if (!(await adminHasPermission(req.admin, req.siteId, definition.permission))) {
    throw governanceError("Permission denied", 403, "ADMIN_PERMISSION_DENIED");
  }
  return definition;
}

async function listPendingGovernanceRequests({ req, take = 100, store = createPrismaStore() }) {
  requireAdminContext(req);
  const records = await store.listPending(req.siteId, Math.min(Number(take) || 100, 100));
  const visible = [];
  for (const record of records) {
    const definition = getGovernanceOperation(record.operation);
    if (definition && (await adminHasPermission(req.admin, req.siteId, definition.permission))) {
      visible.push(serializeGovernanceRequest(record));
    }
  }
  return visible;
}

async function getGovernanceRequest({ req, requestId, store = createPrismaStore() }) {
  requireAdminContext(req);
  const record = await store.getByIdForSite(requestId, req.siteId);
  if (!record) throw governanceError("Governance request not found", 404, "ADMIN_GOVERNANCE_REQUEST_NOT_FOUND");
  await requireOperationPermission(req, record.operation);
  return serializeGovernanceRequest(record);
}

async function decideGovernanceRequest({
  req,
  requestId,
  decision,
  decisionReason,
  store = createPrismaStore(),
}) {
  requireAdminContext(req);
  validateRecentMfa(req);
  normalizeIdempotencyKey(req);
  const reason = normalizeReason(decisionReason);
  const record = await store.getByIdForSite(requestId, req.siteId);
  if (!record) throw governanceError("Governance request not found", 404, "ADMIN_GOVERNANCE_REQUEST_NOT_FOUND");
  const definition = await requireOperationPermission(req, record.operation);
  if (record.makerAdminId === req.admin.id) {
    throw governanceError("Maker cannot decide their own request", 403, "ADMIN_SELF_APPROVAL_DENIED");
  }
  if (record.status === "completed" || record.status === "rejected") {
    return serializeGovernanceRequest(record);
  }
  if (record.status !== "pending") {
    throw governanceError("Governance request is already in progress", 409, "ADMIN_GOVERNANCE_IN_PROGRESS");
  }

  if (decision === "reject") {
    return store.transaction(async (tx) => {
      const rejected = await store.reject(
        record.id,
        {
          actorAdminId: req.admin.id,
          reason,
          correlationId: req.correlationId || null,
        },
        tx
      );
      if (!rejected) return resolveConcurrentDecision(store, record, tx);
      await store.append(
        auditEntry(GOVERNANCE_ACTIONS.rejected, record, req.admin, req, {
          before: { status: "pending", payload: record.actionPayload },
          after: { status: "rejected", decisionReason: reason },
        }),
        tx
      );
      return serializeGovernanceRequest(await store.getByIdForSite(record.id, req.siteId, tx));
    });
  }
  if (decision !== "approve") {
    throw governanceError("Invalid governance decision", 400, "ADMIN_GOVERNANCE_DECISION_INVALID");
  }

  return store.transaction(async (tx) => {
    const claimed = await store.claim(record.id, req.admin.id, tx);
    if (!claimed) return resolveConcurrentDecision(store, record, tx);
    const result = immutableJson(
      await definition.execute({
        tx,
        payload: record.actionPayload,
        actor: req.admin,
        site: { id: req.siteId, code: req.siteCode },
        req,
      })
    );
    await store.append(
      auditEntry(GOVERNANCE_ACTIONS.approved, record, req.admin, req, {
        before: { status: "pending", payload: record.actionPayload },
        after: { status: "completed", result, decisionReason: reason },
      }),
      tx
    );
    const completed = await store.complete(
      record.id,
      result,
      {
        actorAdminId: req.admin.id,
        reason,
        correlationId: req.correlationId || null,
      },
      tx
    );
    return serializeGovernanceRequest(completed);
  });
}

async function resolveConcurrentDecision(store, record, tx) {
  const latest = await store.getByIdForSite(record.id, record.siteId, tx);
  if (latest && (latest.status === "completed" || latest.status === "rejected")) {
    return serializeGovernanceRequest(latest);
  }
  throw governanceError("Governance request is already in progress", 409, "ADMIN_GOVERNANCE_IN_PROGRESS");
}

function requireAdminContext(req) {
  if (!req.admin || !req.admin.id) {
    throw governanceError("Admin authentication required", 401, "ADMIN_AUTH_REQUIRED");
  }
  if (!req.siteId) throw governanceError("Site context is required", 403, "ADMIN_SITE_REQUIRED");
}

module.exports = {
  GOVERNANCE_ACTIONS,
  createPrismaStore,
  executeGovernedWrite,
  listPendingGovernanceRequests,
  getGovernanceRequest,
  decideGovernanceRequest,
  serializeGovernanceRequest,
  requestHash,
};
