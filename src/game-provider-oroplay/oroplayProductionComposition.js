"use strict";

const { createOroplayApprovalEnvelopeService } = require("../services/oroplayApprovalEnvelope.service");
const { createOroplayTransferOrderService } = require("../services/oroplayTransferOrder.service");
const { createOroplayTransferClaimService } = require("../services/oroplayTransferClaim.service");
const { createOroplayExecutionEvidenceService } = require("../services/oroplayExecutionEvidence.service");
const { createOroplayKillSwitchService } = require("../services/oroplayKillSwitch.service");
const { createOroplayReconciliationService } = require("../services/oroplayReconciliation.service");
const { resolveSqlTag } = require("../services/oroplayPersistenceTransaction");
const { createOroplayGovernedTransferDispatch } = require("./oroplayGovernedTransferDispatch");
const { assertOroplayTransferPersistenceOnly } = require("./oroplayTransferSafetyGate");

function createOroplayProductionComposition({
  prisma,
  sql,
  client,
  authoritativeHistory,
  clock = () => new Date(),
  tokenFactory,
}) {
  if (!prisma || typeof prisma.$transaction !== "function") {
    throw new Error("generated Prisma persistence is required for OroPlay production composition.");
  }
  const resolvedSql = resolveSqlTag(sql);
  if (!authoritativeHistory || typeof authoritativeHistory.fetch !== "function") {
    throw new Error("authoritative OroPlay history port is required.");
  }
  const options = { sql: resolvedSql };
  const approvalEnvelopeService = createOroplayApprovalEnvelopeService(prisma, clock, options);
  const transferOrderService = createOroplayTransferOrderService(prisma, clock, options);
  const transferClaimService = createOroplayTransferClaimService(prisma, clock, { ...options, tokenFactory });
  const executionEvidenceService = createOroplayExecutionEvidenceService(prisma, options);
  const killSwitchService = createOroplayKillSwitchService(prisma, options);
  const reconciliationService = createOroplayReconciliationService(
    prisma,
    authoritativeHistory,
    clock,
    {
      ...options,
      recoverStaleDispatchStarted: transferClaimService.recoverStaleDispatchStarted,
    }
  );
  const dispatch = createOroplayGovernedTransferDispatch({
    claimService: transferClaimService,
    killSwitchService,
    client,
    authorizeRuntime: assertOroplayTransferPersistenceOnly,
  });

  return Object.freeze({
    approvalEnvelopeService,
    transferOrderService,
    transferClaimService,
    executionEvidenceService,
    killSwitchService,
    reconciliationService,
    dispatch,
  });
}

module.exports = { createOroplayProductionComposition };
