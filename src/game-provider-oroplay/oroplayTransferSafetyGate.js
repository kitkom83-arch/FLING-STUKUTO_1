"use strict";

const CAPABILITIES = Object.freeze([
  "runtimeEnabled",
  "externalNetworkAllowed",
  "credentialAccessAllowed",
  "providerTransportAllowed",
  "routeWiringAllowed",
  "schedulerWiringAllowed",
  "walletMutationAllowed",
  "ledgerMutationAllowed",
  "migrationApplyAllowed",
  "deploymentAllowed",
]);

function evaluateOroplayTransferPersistenceGate(input = {}) {
  const requested = CAPABILITIES.filter((capability) => input && input[capability] === true);
  return {
    phase: "ORO-4",
    gateStatus: "persistence_only",
    decision: requested.length ? "fail_closed" : "persistence_only",
    blockedReasons: requested.map((capability) => `${capability} is forbidden in ORO-4 persistence-only scope.`),
    persistenceCodeAllowed: true,
    offlineSqlReviewAllowed: true,
    ...Object.fromEntries(CAPABILITIES.map((capability) => [capability, false])),
  };
}

function assertOroplayTransferPersistenceOnly(input = {}) {
  const decision = evaluateOroplayTransferPersistenceGate(input);
  if (decision.decision !== "persistence_only") {
    throw new Error(`OroPlay transfer persistence gate blocked: ${decision.blockedReasons.join("; ")}`);
  }
  return decision;
}

module.exports = {
  evaluateOroplayTransferPersistenceGate,
  assertOroplayTransferPersistenceOnly,
};
