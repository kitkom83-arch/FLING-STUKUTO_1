"use strict";

const {
  validateAuthoritativeHistoryResult,
} = require("../game-provider-oroplay/oroplayAuthoritativeHistory.port");
const {
  normalizeTransferAmount,
} = require("../game-provider-oroplay/oroplayTransferIdentity");
const {
  appendOrderTransition,
  lockAttempt,
  lockOrder,
  lockReconciliationCase,
  lockUserGuard,
  resolveSqlTag,
} = require("./oroplayPersistenceTransaction");

const AMBIGUOUS = new Set(["provider_only", "local_only", "amount_mismatch", "currency_mismatch", "duplicate_provider_order", "unknown_outcome"]);

function deriveClassification(order, providerOrderNo, history) {
  if (history.status === "unavailable") return "authoritative_history_unavailable";
  const records = history.records.filter((record) => record.providerOrderNo === providerOrderNo);
  if (records.length > 1) return "duplicate_provider_order";
  if (records.length === 0) return "unknown_outcome";
  const record = records[0];
  if (record.currency !== order.currency) return "currency_mismatch";
  if (normalizeTransferAmount(record.amount).toFixed(2) !== normalizeTransferAmount(order.amount).toFixed(2)) {
    return "amount_mismatch";
  }
  if (record.outcome === "succeeded") return "matched_success";
  if (record.outcome === "rejected") return "matched_rejected";
  return "unknown_outcome";
}

function deriveConclusiveOutcome(classification) {
  if (classification === "matched_success") return "succeeded";
  if (classification === "matched_rejected") return "rejected";
  throw new Error("reconciliation evidence is not conclusive; case and user guard must remain open.");
}

function createOroplayReconciliationService(prisma, authoritativeHistory, clock = () => new Date(), options = {}) {
  if (!prisma || !authoritativeHistory || typeof authoritativeHistory.fetch !== "function") {
    throw new Error("prisma and an authoritative history port are required.");
  }
  const sql = resolveSqlTag(options.sql);
  const recoverStaleDispatchStarted = options.recoverStaleDispatchStarted;

  async function reconcile(orderId, actor) {
    if (typeof recoverStaleDispatchStarted === "function") {
      await recoverStaleDispatchStarted({ orderId, actor });
    }
    return prisma.$transaction(async (tx) => {
      const orderCandidate = await tx.oroplayTransferOrder.findUnique({ where: { id: orderId } });
      if (!orderCandidate) throw new Error("transfer order not found.");
      const guard = await lockUserGuard(tx, sql, orderCandidate.siteId, orderCandidate.userId);
      const order = await lockOrder(tx, sql, orderId);
      if (!guard.active || guard.orderId !== orderId || order.state !== "unknown_outcome") {
        throw new Error("reconciliation requires the active guarded unknown order.");
      }
      const attemptCandidate = await tx.oroplayTransferAttempt.findFirst({
        where: { orderId, state: "unknown_outcome" },
        orderBy: { attemptNo: "desc" },
        select: { id: true },
      });
      if (!attemptCandidate) throw new Error("active unknown transfer attempt is missing.");
      const attempt = await lockAttempt(tx, sql, orderId, attemptCandidate.id);
      if (attempt.state !== "unknown_outcome" || !attempt.providerOrderNo) {
        throw new Error("active transfer attempt lacks its canonical provider identity.");
      }
      const existingCandidate = await tx.oroplayReconciliationCase.findFirst({
        where: { orderId, state: "open" },
        select: { id: true },
      });
      let existingOpenCase = null;
      if (existingCandidate) {
        existingOpenCase = await lockReconciliationCase(tx, sql, existingCandidate.id);
        if (!existingOpenCase || existingOpenCase.orderId !== orderId || existingOpenCase.state !== "open") {
          throw new Error("the reconciliation case changed while it was being locked.");
        }
      } else {
        const racedOpenCase = await tx.oroplayReconciliationCase.findFirst({
          where: { orderId, state: "open" },
          select: { id: true },
        });
        if (racedOpenCase) {
          throw new Error("an open reconciliation case appeared while the order was being locked; retry reconciliation.");
        }
      }
      if (existingOpenCase) {
        const decision = await tx.oroplayReconciliationResolutionDecision.findFirst({
          where: { caseId: existingOpenCase.id },
          select: { id: true },
        });
        if (decision) {
          throw new Error("approved reconciliation evidence cannot be refreshed.");
        }
      }
      const history = validateAuthoritativeHistoryResult(await authoritativeHistory.fetch(Object.freeze({
        provider: order.provider,
        providerOrderNo: attempt.providerOrderNo,
      })));
      const evidence = await tx.oroplayAuthoritativeHistoryEvidence.create({
        data: {
          siteId: order.siteId,
          userId: order.userId,
          orderId,
          status: history.status,
          reasonCode: history.status === "unavailable" ? history.reasonCode : null,
          records: {
            create: history.records.map((record, index) => ({
              ...record,
              siteId: order.siteId,
              userId: order.userId,
              orderId,
              sequence: index + 1,
            })),
          },
        },
      });
      const classification = deriveClassification(order, attempt.providerOrderNo, history);
      if (existingOpenCase) {
        const sequence = existingOpenCase.transitionSeq + 1;
        const record = await tx.oroplayReconciliationCase.update({
          where: { id_version: { id: existingOpenCase.id, version: existingOpenCase.version } },
          data: {
            evidenceId: evidence.id,
            classification,
            transitionSeq: sequence,
            version: { increment: 1 },
          },
        });
        await tx.oroplayReconciliationTransition.create({
          data: {
            siteId: order.siteId,
            userId: order.userId,
            orderId,
            caseId: record.id,
            sequence,
            fromState: "open",
            toState: "open",
            classification,
            reasonCode: "authoritative_evidence_refreshed",
            actor,
          },
        });
        return record;
      }
      const record = await tx.oroplayReconciliationCase.create({
        data: {
          siteId: order.siteId,
          userId: order.userId,
          orderId,
          evidenceId: evidence.id,
          classification,
          state: "open",
          transitionSeq: 1,
          version: 1,
          retryAllowed: false,
          compensationAllowed: false,
        },
      });
      await tx.oroplayReconciliationTransition.create({
        data: {
          siteId: order.siteId,
          userId: order.userId,
          orderId,
          caseId: record.id,
          sequence: 1,
          fromState: null,
          toState: "open",
          classification,
          reasonCode: classification,
          actor,
        },
      });
      return record;
    });
  }

  async function approveResolutionDecision({ caseId, outcome, approvedBy, reasonCode }) {
    if (!["succeeded", "rejected"].includes(outcome)) throw new Error("resolution decision outcome is invalid.");
    return prisma.$transaction(async (tx) => {
      const candidate = await tx.oroplayReconciliationCase.findUnique({
        where: { id: caseId },
        include: { order: true },
      });
      if (!candidate) throw new Error("reconciliation case not found.");
      await lockUserGuard(tx, sql, candidate.siteId, candidate.userId);
      await lockOrder(tx, sql, candidate.orderId);
      const record = await lockReconciliationCase(tx, sql, caseId);
      if (!record || record.state !== "open") throw new Error("only an open case accepts a resolution decision.");
      const authoritativeOutcome = deriveConclusiveOutcome(record.classification);
      if (outcome !== authoritativeOutcome) {
        throw new Error("resolution decision contradicts authoritative evidence.");
      }
      return tx.oroplayReconciliationResolutionDecision.create({
        data: {
          siteId: record.siteId,
          userId: record.userId,
          orderId: record.orderId,
          caseId,
          outcome,
          approvedBy,
          reasonCode,
          approvedAt: clock(),
        },
      });
    });
  }

  async function resolve({ caseId, decisionId = null, actor }) {
    return prisma.$transaction(async (tx) => {
      const candidate = await tx.oroplayReconciliationCase.findUnique({
        where: { id: caseId },
        include: { order: true, evidence: true },
      });
      if (!candidate) throw new Error("reconciliation case is not open.");
      const guard = await lockUserGuard(tx, sql, candidate.siteId, candidate.userId);
      const order = await lockOrder(tx, sql, candidate.orderId);
      const record = await lockReconciliationCase(tx, sql, caseId);
      if (record.state !== "open") throw new Error("reconciliation case is not open.");
      const authoritativeOutcome = deriveConclusiveOutcome(record.classification);
      const decision = await tx.oroplayReconciliationResolutionDecision.findUnique({ where: { id: decisionId } });
      if (!decision || decision.caseId !== caseId) throw new Error("an approved reconciliation decision is required.");
      const outcome = decision.outcome;
      const reasonCode = decision.reasonCode;
      if (outcome !== authoritativeOutcome) {
        throw new Error("resolution decision contradicts authoritative evidence.");
      }
      const attemptCandidate = await tx.oroplayTransferAttempt.findFirst({
        where: { orderId: record.orderId, state: "unknown_outcome" },
        orderBy: { attemptNo: "desc" },
      });
      if (!attemptCandidate) throw new Error("active unknown transfer attempt is missing.");
      const attempt = await lockAttempt(tx, sql, record.orderId, attemptCandidate.id);
      if (attempt.state !== "unknown_outcome") throw new Error("active transfer attempt is not unresolved.");
      const conflictingOpenCase = await tx.oroplayReconciliationCase.findFirst({
        where: {
          orderId: record.orderId,
          state: "open",
          id: { not: record.id },
        },
        select: { id: true },
      });
      if (conflictingOpenCase) {
        throw new Error("another open reconciliation case prevents guard clearing.");
      }
      const resolvedAt = clock();
      const toState = outcome === "succeeded" ? "resolved_success" : "resolved_rejected";
      const expectedClassification = outcome === "succeeded" ? "matched_success" : "matched_rejected";
      const sequence = record.transitionSeq + 1;
      const updated = await tx.oroplayReconciliationCase.update({
        where: { id_version: { id: caseId, version: record.version } },
        data: {
          state: toState,
          classification: expectedClassification,
          transitionSeq: sequence,
          version: { increment: 1 },
          resolvedAt,
          resolutionDecisionId: decisionId,
        },
      });
      await tx.oroplayReconciliationTransition.create({
        data: {
          siteId: record.siteId,
          userId: record.userId,
          orderId: record.orderId,
          caseId,
          sequence,
          fromState: "open",
          toState,
          classification: expectedClassification,
          reasonCode,
          actor,
        },
      });
      await appendOrderTransition(tx, {
        order,
        attemptId: attempt.id,
        attemptSequence: attempt.attemptNo,
        toState: outcome,
        reasonCode,
        actor,
      });
      await tx.oroplayTransferAttempt.update({
        where: { id: attempt.id },
        data: { state: outcome, concludedAt: resolvedAt },
      });
      if (!guard.active || guard.orderId !== record.orderId) throw new Error("active reconciliation guard is missing.");
      await tx.oroplayUserTransferGuard.update({
        where: { siteId_userId: { siteId: order.siteId, userId: order.userId } },
        data: {
          active: false,
          transitionSeq: Number(guard.transitionSeq) + 1,
          clearedAt: clock(),
          clearedBy: actor,
          clearReason: reasonCode,
          reasonCode: null,
          orderId: null,
          activatedAt: null,
        },
      });
      return updated;
    });
  }

  return Object.freeze({ reconcile, approveResolutionDecision, resolve });
}

module.exports = {
  AMBIGUOUS_RECONCILIATION_CLASSIFICATIONS: AMBIGUOUS,
  deriveClassification,
  deriveConclusiveOutcome,
  createOroplayReconciliationService,
};
