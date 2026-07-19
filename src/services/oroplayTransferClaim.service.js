"use strict";

const crypto = require("crypto");
const {
  appendOrderTransition,
  lockAttempt,
  lockOrder,
  lockTransferControls,
  lockUserGuard,
  resolveSqlTag,
} = require("./oroplayPersistenceTransaction");
const { appendExecutionEvidence } = require("./oroplayExecutionEvidence.service");
const {
  OROPLAY_CLAIM_CANDIDATE_SCAN_LIMIT,
  OROPLAY_EXPIRED_PRE_DISPATCH_ATTEMPT_POLICY,
} = require("../game-provider-oroplay/oroplayTransferPersistence.constants");
const { buildAttemptProviderOrderNo } = require("../game-provider-oroplay/oroplayTransferIdentity");

function createOroplayTransferClaimService(prisma, clock = () => new Date(), options = {}) {
  if (!prisma) throw new Error("prisma is required.");
  const sql = resolveSqlTag(options.sql);
  const tokenFactory = options.tokenFactory || (() => crypto.randomUUID());

  async function claimNextTransferOrder({ workerId, leaseMs }) {
    if (!workerId) throw new Error("workerId is required.");
    if (!Number.isSafeInteger(leaseMs) || leaseMs <= 0) throw new Error("leaseMs must be a positive safe integer.");
    return prisma.$transaction(async (tx) => {
      const candidates = await tx.$queryRaw(sql`
        SELECT o."id", o."siteId", o."userId", o."operation"
        FROM "oroplay_transfer_orders" o
        WHERE o."state" = 'approved'
          AND NOT EXISTS (
            SELECT 1
            FROM "oroplay_user_transfer_guards" g
            WHERE g."siteId" = o."siteId"
              AND g."userId" = o."userId"
              AND g."active" = TRUE
          )
          AND (
            SELECT COUNT(*)::int
            FROM "oroplay_transfer_attempts" a
            WHERE a."orderId" = o."id"
          ) < o."maxPreDispatchAttempts"
          AND NOT EXISTS (
            SELECT 1
            FROM "oroplay_kill_switches" k
            WHERE k."state" = 'blocked'
              AND (
                k."scopeKey" = 'global'
                OR k."scopeKey" = 'site:' || o."siteId"
                OR k."scopeKey" = 'operation:' || o."siteId" || ':' || o."operation"
              )
          )
        ORDER BY o."createdAt", o."id"
        LIMIT ${OROPLAY_CLAIM_CANDIDATE_SCAN_LIMIT}
      `);
      if (!Array.isArray(candidates)) throw new Error("claimable OroPlay transfer orders are unreadable.");
      for (const candidate of candidates) {
        await lockTransferControls(tx, sql, candidate.siteId, candidate.operation);
        const guard = await lockUserGuard(tx, sql, candidate.siteId, candidate.userId);
        if (guard.active) continue;
        const lockedRows = await tx.$queryRaw(sql`
          SELECT *
          FROM "oroplay_transfer_orders"
          WHERE "id" = ${candidate.id}
          FOR UPDATE SKIP LOCKED
        `);
        if (!Array.isArray(lockedRows)) throw new Error("claimable OroPlay transfer order is unreadable.");
        if (lockedRows.length === 0) continue;
        if (lockedRows.length !== 1) throw new Error("claimable OroPlay transfer order identity is ambiguous.");
        const order = lockedRows[0];
        if (order.state !== "approved") continue;

        const lastAttempt = await tx.oroplayTransferAttempt.findFirst({
          where: { orderId: order.id },
          orderBy: { attemptNo: "desc" },
        });
        const attemptNo = (lastAttempt ? lastAttempt.attemptNo : 0) + 1;
        if (attemptNo > order.maxPreDispatchAttempts) continue;
        const providerOrderNo = buildAttemptProviderOrderNo(order, attemptNo);
        const attempt = await tx.oroplayTransferAttempt.create({
          data: {
            siteId: order.siteId,
            userId: order.userId,
            orderId: order.id,
            attemptNo,
            providerOrderNo,
            state: "claimed",
            claimToken: tokenFactory(),
            claimedBy: workerId,
            leaseExpiresAt: new Date(clock().getTime() + leaseMs),
          },
        });
        const updatedOrder = await appendOrderTransition(tx, {
          order,
          attemptId: attempt.id,
          attemptSequence: attempt.attemptNo,
          toState: "claimed",
          reasonCode: "worker_claimed",
          actor: workerId,
        });
        return Object.freeze({
          order: updatedOrder,
          attempt,
          dispatchAuthorized: false,
          providerTransportEnabled: false,
        });
      }
      return null;
    });
  }

  async function renewPreDispatchLease({ orderId, attemptId, claimToken, leaseMs }) {
    if (!Number.isSafeInteger(leaseMs) || leaseMs <= 0) throw new Error("leaseMs must be positive.");
    return prisma.$transaction(async (tx) => {
      const candidate = await tx.oroplayTransferOrder.findUnique({ where: { id: orderId } });
      if (!candidate) throw new Error("transfer order not found.");
      await lockTransferControls(tx, sql, candidate.siteId, candidate.operation);
      await lockUserGuard(tx, sql, candidate.siteId, candidate.userId);
      await lockOrder(tx, sql, orderId);
      const attempt = await lockAttempt(tx, sql, orderId, attemptId);
      if (attempt.state !== "claimed" || attempt.claimToken !== claimToken || attempt.dispatchStartedAt) {
        throw new Error("only the current pre-dispatch claim can be renewed.");
      }
      if (attempt.leaseExpiresAt <= clock()) throw new Error("expired claims cannot be renewed.");
      return tx.oroplayTransferAttempt.update({
        where: { id: attemptId },
        data: { leaseExpiresAt: new Date(clock().getTime() + leaseMs) },
      });
    });
  }

  async function releaseExpiredPreDispatchClaim({ orderId, attemptId, actor }) {
    if (OROPLAY_EXPIRED_PRE_DISPATCH_ATTEMPT_POLICY !== "create_next_attempt") {
      throw new Error("unsupported expired pre-dispatch attempt policy.");
    }
    return prisma.$transaction(async (tx) => {
      const candidate = await tx.oroplayTransferOrder.findUnique({ where: { id: orderId } });
      if (!candidate) throw new Error("transfer order not found.");
      await lockTransferControls(tx, sql, candidate.siteId, candidate.operation);
      await lockUserGuard(tx, sql, candidate.siteId, candidate.userId);
      const order = await lockOrder(tx, sql, orderId);
      const attempt = await lockAttempt(tx, sql, orderId, attemptId);
      if (order.state !== "claimed" || attempt.state !== "claimed" || attempt.dispatchStartedAt ||
          attempt.leaseExpiresAt > clock()) {
        throw new Error("only an expired pre-dispatch claim can be released.");
      }
      await tx.oroplayTransferAttempt.update({
        where: { id: attempt.id },
        data: { state: "released_pre_dispatch", releasedAt: clock() },
      });
      return appendOrderTransition(tx, {
        order,
        attemptId,
        attemptSequence: attempt.attemptNo,
        toState: "approved",
        reasonCode: "pre_dispatch_lease_expired",
        actor,
      });
    });
  }

  async function markDispatchStarted({ orderId, attemptId, claimToken, actor, authorize }) {
    if (typeof authorize !== "function") {
      throw new Error("transaction-bound transfer authorization is required at dispatch.");
    }
    return prisma.$transaction(async (tx) => {
      const candidate = await tx.oroplayTransferOrder.findUnique({ where: { id: orderId } });
      if (!candidate) throw new Error("transfer order not found.");
      await authorize({ tx, siteId: candidate.siteId, operation: candidate.operation });
      const guard = await lockUserGuard(tx, sql, candidate.siteId, candidate.userId);
      if (guard.active && guard.orderId !== orderId) throw new Error("user has a different unresolved transfer.");
      let order = await lockOrder(tx, sql, orderId);
      let attempt = await lockAttempt(tx, sql, orderId, attemptId);
      if (order.state !== "claimed" || attempt.state !== "claimed" ||
          attempt.claimToken !== claimToken || attempt.leaseExpiresAt <= clock()) {
        throw new Error("claim is absent, stale, or not at the dispatch boundary.");
      }
      if (!attempt.providerOrderNo) throw new Error("claimed transfer attempt lacks its canonical provider identity.");

      const at = clock();
      attempt = await tx.oroplayTransferAttempt.update({
        where: { id: attempt.id },
        data: { state: "dispatch_started", dispatchStartedAt: at },
      });
      order = await appendOrderTransition(tx, {
        order,
        attemptId,
        attemptSequence: attempt.attemptNo,
        toState: "dispatch_started",
        reasonCode: "dispatch_boundary_started",
        actor,
      });
      await appendExecutionEvidence(tx, {
        order,
        attemptId: attempt.id,
        kind: "dispatch_boundary",
        statusCode: "dispatch_started",
        sourceCode: "governed_dispatch",
        summary: "Governed dispatch boundary persisted before transport",
      });
      await tx.oroplayUserTransferGuard.update({
        where: { siteId_userId: { siteId: order.siteId, userId: order.userId } },
        data: {
          active: true,
          reasonCode: "dispatch_started",
          orderId,
          transitionSeq: Number(guard.transitionSeq) + 1,
          activatedAt: at,
          clearedAt: null,
          clearedBy: null,
          clearReason: null,
        },
      });
      return Object.freeze({
        order: Object.freeze({ ...order }),
        attempt: Object.freeze({ ...attempt }),
        dispatchAuthorized: true,
      });
    });
  }

  async function markUnknownOutcome({
    orderId,
    attemptId,
    claimToken,
    actor,
    classification,
    sourceCode,
    errorClass = null,
    httpStatus = null,
  }) {
    return prisma.$transaction(async (tx) => {
      const candidate = await tx.oroplayTransferOrder.findUnique({ where: { id: orderId } });
      if (!candidate) throw new Error("transfer order not found.");
      await lockTransferControls(tx, sql, candidate.siteId, candidate.operation);
      const guard = await lockUserGuard(tx, sql, candidate.siteId, candidate.userId);
      let order = await lockOrder(tx, sql, orderId);
      const attempt = await lockAttempt(tx, sql, orderId, attemptId);
      if (order.state !== "dispatch_started" || attempt.state !== "dispatch_started" ||
          attempt.claimToken !== claimToken || !attempt.providerOrderNo) {
        throw new Error("only the persisted dispatch attempt can enter unknown_outcome.");
      }
      if (!guard.active || guard.orderId !== orderId) {
        throw new Error("the unresolved same-user guard is missing.");
      }

      const at = clock();
      await tx.oroplayTransferAttempt.update({
        where: { id: attempt.id },
        data: { state: "unknown_outcome", unknownOutcomeAt: at },
      });
      order = await appendOrderTransition(tx, {
        order,
        attemptId,
        attemptSequence: attempt.attemptNo,
        toState: "unknown_outcome",
        reasonCode: "dispatch_outcome_not_authoritative",
        actor,
      });
      await appendExecutionEvidence(tx, {
        order,
        attemptId,
        kind: errorClass ? "provider_error" : "provider_response",
        statusCode: "unknown_outcome",
        classification,
        sourceCode,
        errorClass,
        httpStatus,
        summary: "Provider result requires authoritative reconciliation",
      });
      await tx.oroplayUserTransferGuard.update({
        where: { siteId_userId: { siteId: order.siteId, userId: order.userId } },
        data: {
          active: true,
          reasonCode: "unknown_outcome",
          orderId,
          transitionSeq: Number(guard.transitionSeq) + 1,
        },
      });
      return Object.freeze({
        orderId,
        attemptId,
        providerOrderNo: attempt.providerOrderNo,
        orderState: order.state,
        classification,
        reconciliationRequired: true,
      });
    });
  }

  async function recoverStaleDispatchStarted({ orderId, actor }) {
    if (!orderId) throw new Error("orderId is required.");
    if (!actor) throw new Error("actor is required.");
    return prisma.$transaction(async (tx) => {
      const candidate = await tx.oroplayTransferOrder.findUnique({ where: { id: orderId } });
      if (!candidate) throw new Error("transfer order not found.");
      const attemptCandidate = await tx.oroplayTransferAttempt.findFirst({
        where: { orderId },
        orderBy: { attemptNo: "desc" },
        select: { id: true },
      });
      if (!attemptCandidate) throw new Error("transfer order has no durable attempt.");

      const guard = await lockUserGuard(tx, sql, candidate.siteId, candidate.userId);
      let order = await lockOrder(tx, sql, orderId);
      const attempt = await lockAttempt(tx, sql, orderId, attemptCandidate.id);
      if (!guard.active || guard.orderId !== orderId) {
        throw new Error("the unresolved same-user guard is missing.");
      }
      if (!attempt.providerOrderNo) {
        throw new Error("persisted dispatch attempt lacks its canonical provider identity.");
      }
      if (order.state === "unknown_outcome" && attempt.state === "unknown_outcome") {
        return Object.freeze({
          orderId,
          attemptId: attempt.id,
          providerOrderNo: attempt.providerOrderNo,
          recovered: false,
          reconciliationRequired: true,
        });
      }
      if (order.state !== "dispatch_started" || attempt.state !== "dispatch_started" ||
          !attempt.dispatchStartedAt || !attempt.leaseExpiresAt || attempt.leaseExpiresAt > clock()) {
        throw new Error("only an expired persisted dispatch can be recovered.");
      }

      const at = clock();
      await tx.oroplayTransferAttempt.update({
        where: { id: attempt.id },
        data: { state: "unknown_outcome", unknownOutcomeAt: at },
      });
      order = await appendOrderTransition(tx, {
        order,
        attemptId: attempt.id,
        attemptSequence: attempt.attemptNo,
        toState: "unknown_outcome",
        reasonCode: "stale_dispatch_requires_inquiry",
        actor,
      });
      await appendExecutionEvidence(tx, {
        order,
        attemptId: attempt.id,
        kind: "provider_response",
        statusCode: "unknown_outcome",
        classification: "unknown_outcome",
        sourceCode: "stale_dispatch_recovery",
        summary: "Expired persisted dispatch requires authoritative reconciliation",
      });
      await tx.oroplayUserTransferGuard.update({
        where: { siteId_userId: { siteId: order.siteId, userId: order.userId } },
        data: {
          active: true,
          reasonCode: "unknown_outcome",
          orderId,
          transitionSeq: Number(guard.transitionSeq) + 1,
        },
      });
      return Object.freeze({
        orderId,
        attemptId: attempt.id,
        providerOrderNo: attempt.providerOrderNo,
        recovered: true,
        reconciliationRequired: true,
      });
    });
  }

  async function markDispatchStartedUnknown({ orderId, attemptId, claimToken, actor }) {
    await markDispatchStarted({
      orderId,
      attemptId,
      claimToken,
      actor,
      authorize: ({ tx, siteId, operation }) => lockTransferControls(tx, sql, siteId, operation),
    });
    return markUnknownOutcome({
      orderId,
      attemptId,
      claimToken,
      actor,
      classification: "unknown_outcome",
      sourceCode: "compatibility_no_transport",
    });
  }

  async function recordConclusiveAttemptOutcome({ orderId, attemptId, outcome, actor, reasonCode }) {
    void orderId; void attemptId; void outcome; void actor; void reasonCode;
    throw new Error("direct terminal outcomes are disabled; resolve unknown outcomes through authoritative reconciliation.");
  }

  return Object.freeze({
    claimNextTransferOrder,
    claimNext: claimNextTransferOrder,
    renewPreDispatchLease,
    markDispatchStarted,
    markUnknownOutcome,
    recoverStaleDispatchStarted,
    markDispatchStartedUnknown,
    enterUnknownOutcomeBeforeDispatch: markDispatchStartedUnknown,
    recordConclusiveAttemptOutcome,
    releaseExpiredPreDispatchClaim,
    releaseExpiredPreDispatch: releaseExpiredPreDispatchClaim,
  });
}

module.exports = { createOroplayTransferClaimService };
