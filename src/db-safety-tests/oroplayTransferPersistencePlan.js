"use strict";

const GATE_2_VERIFICATION_STATUS = Object.freeze({
  status: "pending_separate_approval",
  scope: Object.freeze([
    "PostgreSQL triggers and constraints",
    "row and advisory lock behavior",
    "FOR UPDATE SKIP LOCKED concurrency",
    "transaction isolation and rollback",
    "restart and reconnect durability",
    "approval consume/revoke arbitration",
    "absent-row and first-guard races",
    "contiguous transition sequencing",
    "direct-SQL evidence enforcement",
    "external provider exactly-once behavior",
  ]),
});

const ORO4_TRANSFER_PERSISTENCE_CASES = Object.freeze([
  Object.freeze({
    id: "schema-constraints-and-triggers",
    assertion: "Invalid currency, amount, state, scope, mutable approvals, and changed append-only evidence are rejected.",
  }),
  Object.freeze({
    id: "two-worker-claim",
    assertion: "Two workers create exactly one active attempt and one claimed transition for an order.",
  }),
  Object.freeze({
    id: "same-intent-creation-race",
    assertion: "Concurrent same-intent creation produces one order, one approval use, and one initial transition.",
  }),
  Object.freeze({
    id: "lease-restart",
    assertion: "An expired pre-dispatch claim is released and can be reclaimed with the next attempt number.",
  }),
  Object.freeze({
    id: "pre-dispatch-crash",
    assertion: "A crash before dispatch leaves no provider-capable authorization and remains safely reclaimable after expiry.",
  }),
  Object.freeze({
    id: "post-dispatch-crash",
    assertion: "A crash after provider mutation leaves dispatch_started durable; expiry recovery persists unknown_outcome and cannot create another claim or provider mutation.",
  }),
  Object.freeze({
    id: "unknown-outcome-user-block",
    assertion: "An active guard blocks every operation for the same site/user while an independent user progresses.",
  }),
  Object.freeze({
    id: "approved-reconciliation",
    assertion: "Only matching authoritative evidence plus an approved consistent decision terminalizes the order and clears the guard.",
  }),
  Object.freeze({
    id: "persistent-kill-switches",
    assertion: "Global, site, and operation blocks survive reconnect and any applicable block prevents claims.",
  }),
  Object.freeze({
    id: "approval-consume-revoke-race",
    assertion: "Concurrent approval consume and revoke permit exactly one disposition and leave no partial order or transition.",
  }),
  Object.freeze({
    id: "first-guard-race",
    assertion: "Concurrent first guard activation and same-user creation serialize, and the guarded creation is denied.",
  }),
  Object.freeze({
    id: "absent-control-row-race",
    assertion: "Concurrent creation of a previously absent scoped block cannot be bypassed by order creation or claim.",
  }),
  Object.freeze({
    id: "transaction-rollback-injection",
    assertion: "Failure after every projection or append-only write rolls the complete transaction back.",
  }),
  Object.freeze({
    id: "bounded-skip-locked",
    assertion: "Concurrent workers skip locked candidates within the fixed bound without duplicate active claims.",
  }),
  Object.freeze({
    id: "direct-sql-evidence-enforcement",
    assertion: "Database privileges or validation prevent direct-SQL secret-shaped and malformed sanitized evidence.",
  }),
  Object.freeze({
    id: "contiguous-transition-sequences",
    assertion: "Concurrent state changes preserve unique contiguous order and guard transition sequences.",
  }),
]);

function validatePlan() {
  const ids = new Set();
  for (const testCase of ORO4_TRANSFER_PERSISTENCE_CASES) {
    if (!testCase.id || !testCase.assertion) throw new Error("ORO-4 rehearsal cases require exact assertions.");
    if (ids.has(testCase.id)) throw new Error(`Duplicate ORO-4 rehearsal case: ${testCase.id}`);
    ids.add(testCase.id);
  }
  if (ids.size !== 16) throw new Error("ORO-4 rehearsal plan is incomplete.");
  return true;
}

if (require.main === module) {
  validatePlan();
  console.log(`ORO-4 DB rehearsal plan: PASS (${ORO4_TRANSFER_PERSISTENCE_CASES.length} cases; Gate 2 verification pending; no connection attempted)`);
}

module.exports = {
  GATE_2_VERIFICATION_STATUS,
  ORO4_TRANSFER_PERSISTENCE_CASES,
  validatePlan,
};
