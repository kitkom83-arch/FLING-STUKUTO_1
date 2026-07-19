"use strict";

const crypto = require("crypto");
const {
  buildApprovalEnvelopeDigest,
  normalizeAuthorizationLimits,
  normalizeTransferAmount,
} = require("../game-provider-oroplay/oroplayTransferIdentity");
const {
  lockAdvisoryKey,
  lockApprovalEnvelope,
  resolveSqlTag,
} = require("./oroplayPersistenceTransaction");

function timingSafeDigestEqual(left, right) {
  const a = Buffer.from(String(left || ""), "utf8");
  const b = Buffer.from(String(right || ""), "utf8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function createOroplayApprovalEnvelopeService(prisma, clock = () => new Date(), options = {}) {
  if (!prisma) throw new Error("prisma is required.");
  const sql = resolveSqlTag(options.sql);
  return Object.freeze({
    async create(input) {
      const now = clock();
      const issuedAt = new Date(input.issuedAt);
      const expiresAt = new Date(input.expiresAt);
      if (Number.isNaN(issuedAt.getTime()) || Number.isNaN(expiresAt.getTime())) {
        throw new Error("approval validity window is invalid.");
      }
      if (issuedAt > now || issuedAt >= expiresAt || now >= expiresAt) {
        throw new Error("approval requires issuedAt <= now < expiresAt.");
      }
      const authorizationLimits = normalizeAuthorizationLimits(input.authorizationLimits);
      const digest = buildApprovalEnvelopeDigest({ ...input, issuedAt, expiresAt, authorizationLimits });
      return prisma.oroplayApprovalEnvelope.create({
        data: {
          siteId: input.siteId,
          userId: input.userId,
          operation: input.operation,
          businessReference: input.businessReference,
          amount: normalizeTransferAmount(input.amount),
          currency: input.currency,
          maxPreDispatchAttempts: authorizationLimits.maxPreDispatchAttempts,
          digest,
          approvedBy: input.approvedBy,
          issuedAt,
          expiresAt,
        },
      });
    },

    async revoke({ digest, revokedBy, reasonCode }) {
      if (!digest || !revokedBy || !reasonCode) throw new Error("digest, revokedBy, and reasonCode are required.");
      return prisma.$transaction(async (tx) => {
        await lockAdvisoryKey(tx, sql, `approval:${digest}`);
        await lockApprovalEnvelope(tx, sql, digest);
        const envelope = await tx.oroplayApprovalEnvelope.findUnique({ where: { digest }, include: { use: true } });
        if (!envelope) throw new Error("approval envelope not found.");
        if (envelope.use) throw new Error("a consumed approval cannot be revoked.");
        return tx.oroplayApprovalEnvelopeRevocation.create({
          data: {
            siteId: envelope.siteId,
            userId: envelope.userId,
            envelopeId: envelope.id,
            revokedBy,
            reasonCode,
          },
        });
      });
    },
  });
}

module.exports = {
  createOroplayApprovalEnvelopeService,
  timingSafeDigestEqual,
};
