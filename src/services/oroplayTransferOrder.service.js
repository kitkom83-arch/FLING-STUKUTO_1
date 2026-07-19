"use strict";

const crypto = require("crypto");
const {
  buildApprovalEnvelopeDigest,
  buildProviderOrderNo,
  buildTransferIntentKey,
  normalizeTransferAmount,
} = require("../game-provider-oroplay/oroplayTransferIdentity");
const { OROPLAY_TRANSFER_PROVIDER } = require("../game-provider-oroplay/oroplayTransferPersistence.constants");
const { timingSafeDigestEqual } = require("./oroplayApprovalEnvelope.service");
const {
  lockAdvisoryKey,
  lockApprovalEnvelope,
  lockTransferControls,
  lockUserGuard,
  resolveSqlTag,
} = require("./oroplayPersistenceTransaction");

function amountEquals(left, right) {
  return normalizeTransferAmount(left).toFixed(2) === normalizeTransferAmount(right).toFixed(2);
}

function assertExactReplay(existing, canonical, input, intentKey, orderNo) {
  const matches = (
    existing.intentKey === intentKey &&
    existing.siteId === input.siteId &&
    existing.userId === input.userId &&
    existing.provider === OROPLAY_TRANSFER_PROVIDER &&
    existing.orderNo === orderNo &&
    existing.operation === input.operation &&
    existing.businessReference === input.businessReference &&
    amountEquals(existing.amount, canonical.amount) &&
    existing.currency === canonical.currency &&
    timingSafeDigestEqual(existing.approvalDigest, input.approvalDigest)
  );
  if (!matches) {
    throw new Error("deterministic transfer replay conflicts with the persisted canonical intent.");
  }
  return Object.freeze({ ...existing });
}

function createOroplayTransferOrderService(prisma, clock = () => new Date(), options = {}) {
  if (!prisma) throw new Error("prisma is required.");
  const sql = resolveSqlTag(options.sql);
  return Object.freeze({
    async createFromApproval(input) {
      const canonical = {
        ...input,
        amount: normalizeTransferAmount(input.amount),
        currency: input.currency,
      };
      const intentKey = buildTransferIntentKey(canonical);
      const orderNo = buildProviderOrderNo(canonical);
      return prisma.$transaction(async (tx) => {
        await lockTransferControls(tx, sql, input.siteId, input.operation);
        const guard = await lockUserGuard(tx, sql, input.siteId, input.userId);
        const existing = await tx.oroplayTransferOrder.findUnique({ where: { intentKey } });
        if (guard.active) throw new Error("user has an unresolved OroPlay transfer outcome.");
        if (existing) {
          return Object.freeze({
            order: assertExactReplay(existing, canonical, input, intentKey, orderNo),
            replay: true,
          });
        }

        await lockAdvisoryKey(tx, sql, `approval:${input.approvalDigest}`);
        await lockApprovalEnvelope(tx, sql, input.approvalDigest);
        const approval = await tx.oroplayApprovalEnvelope.findUnique({
          where: { digest: input.approvalDigest },
          include: { use: true, revocation: true },
        });
        const now = clock();
        if (!approval || approval.use || approval.revocation) {
          throw new Error("approval is absent, consumed, or revoked.");
        }
        if (approval.issuedAt > now || now >= approval.expiresAt) {
          throw new Error("approval requires issuedAt <= now < expiresAt.");
        }
        const expectedDigest = buildApprovalEnvelopeDigest({
          siteId: approval.siteId,
          userId: approval.userId,
          operation: approval.operation,
          businessReference: approval.businessReference,
          amount: approval.amount,
          currency: approval.currency,
          authorizationLimits: { maxPreDispatchAttempts: approval.maxPreDispatchAttempts },
          issuedAt: approval.issuedAt,
          expiresAt: approval.expiresAt,
        });
        if (!timingSafeDigestEqual(input.approvalDigest, approval.digest) ||
            !timingSafeDigestEqual(expectedDigest, approval.digest)) {
          throw new Error("approval digest validation failed.");
        }
        if (
          approval.siteId !== input.siteId ||
          approval.userId !== input.userId ||
          approval.operation !== input.operation ||
          approval.businessReference !== input.businessReference ||
          approval.currency !== canonical.currency ||
          !amountEquals(approval.amount, canonical.amount)
        ) {
          throw new Error("approval envelope does not match the exact transfer intent.");
        }
        const approvalUseId = crypto.randomUUID();
        const order = await tx.oroplayTransferOrder.create({
          data: {
            siteId: input.siteId,
            userId: input.userId,
            intentKey,
            provider: OROPLAY_TRANSFER_PROVIDER,
            orderNo,
            operation: input.operation,
            businessReference: input.businessReference,
            amount: canonical.amount,
            currency: canonical.currency,
            approvalDigest: input.approvalDigest,
            approvalUseId,
            maxPreDispatchAttempts: approval.maxPreDispatchAttempts,
            state: "approved",
            transitionSeq: 1,
            version: 1,
          },
        });
        await tx.oroplayApprovalEnvelopeUse.create({
          data: {
            id: approvalUseId,
            siteId: input.siteId,
            userId: input.userId,
            envelopeId: approval.id,
            envelopeDigest: approval.digest,
            orderId: order.id,
          },
        });
        await tx.oroplayTransferStateTransition.create({
          data: {
            siteId: input.siteId,
            userId: input.userId,
            orderId: order.id,
            sequence: 1,
            fromState: null,
            toState: "approved",
            reasonCode: "approval_consumed",
            actor: input.actor,
          },
        });
        return Object.freeze({ order: Object.freeze({ ...order }), replay: false });
      });
    },
  });
}

module.exports = { assertExactReplay, createOroplayTransferOrderService };
