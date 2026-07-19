"use strict";

const FIXTURE = Object.freeze({
  siteId: "00000000-0000-4000-8000-000000000401",
  userId: "00000000-0000-4000-8000-000000000402",
  otherUserId: "00000000-0000-4000-8000-000000000403",
  approvalId: "00000000-0000-4000-8000-000000000404",
  orderId: "00000000-0000-4000-8000-000000000405",
  attemptId: "00000000-0000-4000-8000-000000000406",
  caseId: "00000000-0000-4000-8000-000000000407",
  workerA: "oro4-rehearsal-worker-a",
  workerB: "oro4-rehearsal-worker-b",
  amount: "100.00",
  currency: "THB",
  operation: "deposit",
});

const REQUIRED_EXECUTOR_METHODS = Object.freeze([
  "reset",
  "execute",
  "snapshot",
  "disconnect",
  "reconnect",
]);

function assertExecutor(executor) {
  if (!executor || typeof executor !== "object") {
    throw new TypeError("An injected ORO-4 rehearsal executor is required.");
  }
  for (const method of REQUIRED_EXECUTOR_METHODS) {
    if (typeof executor[method] !== "function") {
      throw new TypeError(`ORO-4 rehearsal executor.${method}() is required.`);
    }
  }
}

function exact(actual, expected, message) {
  const actualJson = JSON.stringify(actual);
  const expectedJson = JSON.stringify(expected);
  if (actualJson !== expectedJson) {
    throw new Error(`${message}: expected ${expectedJson}, received ${actualJson}`);
  }
}

function createBarrier(participants) {
  let arrived = 0;
  let release;
  const released = new Promise((resolve) => {
    release = resolve;
  });
  return Object.freeze({
    async wait() {
      arrived += 1;
      if (arrived === participants) release();
      await released;
    },
  });
}

async function race(operations) {
  const barrier = createBarrier(operations.length);
  return Promise.allSettled(
    operations.map(async (operation) => {
      await barrier.wait();
      return operation();
    })
  );
}

async function expectSnapshot(executor, caseId, expected) {
  exact(await executor.snapshot(caseId), expected, `${caseId} snapshot`);
}

async function schemaIntegrity(executor, caseId) {
  await executor.reset(caseId, FIXTURE);
  const result = await executor.execute("verify_schema_integrity", {
    caseId,
    checks: [
      "tenant_mismatch_rejected",
      "attempt_order_mismatch_rejected",
      "guard_order_fk_rejected",
      "invalid_currency_rejected",
      "invalid_amount_rejected",
      "invalid_state_rejected",
      "invalid_scope_rejected",
      "approval_immutable",
      "transition_append_only",
      "evidence_append_only",
      "one_active_claim",
    ],
  });
  exact(result, {
    tenant_mismatch_rejected: true,
    attempt_order_mismatch_rejected: true,
    guard_order_fk_rejected: true,
    invalid_currency_rejected: true,
    invalid_amount_rejected: true,
    invalid_state_rejected: true,
    invalid_scope_rejected: true,
    approval_immutable: true,
    transition_append_only: true,
    evidence_append_only: true,
    one_active_claim: true,
  }, caseId);
}

async function twoWorkerClaim(executor, caseId) {
  await executor.reset(caseId, FIXTURE);
  await executor.execute("seed_approved_order", { caseId, fixture: FIXTURE });
  const results = await race([
    () => executor.execute("claim_next", { caseId, workerId: FIXTURE.workerA }),
    () => executor.execute("claim_next", { caseId, workerId: FIXTURE.workerB }),
  ]);
  exact(results.filter((item) => item.status === "fulfilled" && item.value !== null).length, 1, caseId);
  await expectSnapshot(executor, caseId, {
    orderState: "claimed",
    projectionVersion: 2,
    transitionSequence: 2,
    attempts: 1,
    activeClaims: 1,
  });
}

async function sameIntentCreationRace(executor, caseId) {
  await executor.reset(caseId, FIXTURE);
  const results = await race([
    () => executor.execute("create_order", { caseId, fixture: FIXTURE }),
    () => executor.execute("create_order", { caseId, fixture: FIXTURE }),
  ]);
  exact(results.filter((item) => item.status === "fulfilled").length, 2, caseId);
  await expectSnapshot(executor, caseId, {
    orders: 1,
    approvalUses: 1,
    initialTransitions: 1,
  });
}

async function leaseRestart(executor, caseId) {
  await executor.reset(caseId, FIXTURE);
  await executor.execute("seed_approved_order", { caseId, fixture: FIXTURE });
  await executor.execute("claim_next", { caseId, workerId: FIXTURE.workerA });
  await executor.disconnect();
  await executor.reconnect();
  await executor.execute("advance_clock_past_lease", { caseId });
  await executor.execute("release_expired_claim", { caseId });
  await executor.execute("claim_next", { caseId, workerId: FIXTURE.workerB });
  await expectSnapshot(executor, caseId, {
    orderState: "claimed",
    projectionVersion: 4,
    transitionSequence: 4,
    attempts: 2,
    activeClaims: 1,
  });
}

async function preDispatchCrash(executor, caseId) {
  await executor.reset(caseId, FIXTURE);
  await executor.execute("seed_approved_order", { caseId, fixture: FIXTURE });
  await executor.execute("claim_next", { caseId, workerId: FIXTURE.workerA });
  await executor.execute("simulate_process_crash", { caseId });
  await executor.disconnect();
  await executor.reconnect();
  await executor.execute("advance_clock_past_lease", { caseId });
  await executor.execute("release_expired_claim", { caseId });
  await executor.execute("claim_next", { caseId, workerId: FIXTURE.workerB });
  await expectSnapshot(executor, caseId, {
    orderState: "claimed",
    dispatchStartedTransitions: 0,
    unknownOutcomeTransitions: 0,
    attempts: 2,
    providerTransportCalls: 0,
  });
}

async function postDispatchCrash(executor, caseId) {
  await executor.reset(caseId, FIXTURE);
  await executor.execute("seed_approved_order", { caseId, fixture: FIXTURE });
  await executor.execute("claim_next", { caseId, workerId: FIXTURE.workerA });
  await executor.execute("mark_dispatch_started", { caseId });
  await executor.disconnect();
  await executor.reconnect();
  await executor.execute("advance_clock_past_lease", { caseId });
  await executor.execute("recover_stale_dispatch_started", { caseId });
  exact(
    await executor.execute("claim_next", { caseId, workerId: FIXTURE.workerB }),
    null,
    `${caseId} redispatch`
  );
  await expectSnapshot(executor, caseId, {
    orderState: "unknown_outcome",
    states: ["approved", "claimed", "dispatch_started", "unknown_outcome"],
    activeGuards: 1,
    activeClaims: 1,
    providerTransportCalls: 1,
  });
}

async function unknownOutcomeUserBlock(executor, caseId) {
  await executor.reset(caseId, FIXTURE);
  await executor.execute("seed_unknown_outcome", { caseId, fixture: FIXTURE });
  const results = await race([
    () => executor.execute("create_order", { caseId, fixture: FIXTURE }),
    () => executor.execute("create_order", {
      caseId,
      fixture: {
        ...FIXTURE,
        operation: "withdraw",
        orderId: "00000000-0000-4000-8000-000000000408",
      },
    }),
    () => executor.execute("create_order", {
      caseId,
      fixture: {
        ...FIXTURE,
        userId: FIXTURE.otherUserId,
        orderId: "00000000-0000-4000-8000-000000000409",
      },
    }),
  ]);
  exact(results.map((item) => item.status), ["rejected", "rejected", "fulfilled"], caseId);
  await expectSnapshot(executor, caseId, {
    guardedUserNewOrders: 0,
    otherUserNewOrders: 1,
    activeGuards: 1,
  });
}

async function approvedReconciliation(executor, caseId) {
  await executor.reset(caseId, FIXTURE);
  await executor.execute("seed_unknown_outcome", { caseId, fixture: FIXTURE });
  await executor.execute("store_authoritative_evidence", { caseId, classification: "ambiguous" });
  exact(
    await executor.execute("attempt_resolution", { caseId, decision: "succeeded" }),
    { resolved: false, reason: "evidence_not_conclusive" },
    `${caseId} ambiguous resolution`
  );
  await expectSnapshot(executor, caseId, {
    orderState: "unknown_outcome",
    attemptState: "unknown_outcome",
    caseState: "open",
    activeGuards: 1,
  });
  await executor.execute("store_authoritative_evidence", { caseId, classification: "matched_success" });
  await executor.execute("approve_resolution", { caseId, decision: "succeeded" });
  await executor.execute("attempt_resolution", { caseId, decision: "succeeded" });
  await expectSnapshot(executor, caseId, {
    orderState: "succeeded",
    attemptState: "succeeded",
    caseState: "resolved_success",
    activeGuards: 0,
  });
}

async function persistentKillSwitches(executor, caseId) {
  await executor.reset(caseId, FIXTURE);
  await executor.execute("seed_approved_order", { caseId, fixture: FIXTURE });
  for (const scope of ["global", "site", "operation"]) {
    await executor.execute("set_kill_switch", { caseId, scope, blocked: true });
    await executor.disconnect();
    await executor.reconnect();
    exact(
      await executor.execute("claim_next", { caseId, workerId: FIXTURE.workerA }),
      null,
      `${caseId} ${scope} denial`
    );
    await executor.execute("set_kill_switch", { caseId, scope, blocked: false });
  }
  await expectSnapshot(executor, caseId, {
    orderState: "approved",
    attempts: 0,
    providerTransportCalls: 0,
  });
}

async function approvalConsumeRevokeRace(executor, caseId) {
    await executor.reset(caseId, FIXTURE);
    const results = await race([
      () => executor.execute("consume_approval", { caseId, fixture: FIXTURE }),
      () => executor.execute("revoke_approval", { caseId, approvalId: FIXTURE.approvalId }),
    ]);
    exact(results.filter((item) => item.status === "fulfilled").length, 1, caseId);
    exact(await executor.execute("approval_arbitration_result", { caseId }), {
      totalDispositions: 1,
      partialOrder: false,
      partialTransition: false,
    }, caseId);
}

async function firstGuardRace(executor, caseId) {
    await executor.reset(caseId, FIXTURE);
    await executor.execute("verify_first_guard_race", { caseId, fixture: FIXTURE });
    await expectSnapshot(executor, caseId, {
      activeGuards: 1,
      guardedUserNewOrders: 0,
    });
}

async function absentControlRowRace(executor, caseId) {
    await executor.reset(caseId, FIXTURE);
    exact(await executor.execute("verify_absent_control_row_race", { caseId, fixture: FIXTURE }), {
      bypassedCreates: 0,
      bypassedClaims: 0,
    }, caseId);
}

async function transactionRollbackInjection(executor, caseId) {
    await executor.reset(caseId, FIXTURE);
    exact(await executor.execute("verify_rollback_after_each_write", { caseId, fixture: FIXTURE }), {
      partialOrders: 0,
      partialAttempts: 0,
      partialTransitions: 0,
      partialEvidence: 0,
      partialGuards: 0,
    }, caseId);
}

async function boundedSkipLocked(executor, caseId) {
    await executor.reset(caseId, FIXTURE);
    exact(await executor.execute("verify_bounded_skip_locked", { caseId, fixture: FIXTURE }), {
      duplicateClaims: 0,
      candidatesExaminedAtMost: 25,
    }, caseId);
}

async function directSqlEvidenceEnforcement(executor, caseId) {
    await executor.reset(caseId, FIXTURE);
    exact(await executor.execute("verify_direct_sql_evidence_enforcement", { caseId }), {
      secretShapedRejected: true,
      malformedRejected: true,
    }, caseId);
}

async function contiguousTransitionSequences(executor, caseId) {
    await executor.reset(caseId, FIXTURE);
    exact(await executor.execute("verify_contiguous_transition_sequences", { caseId, fixture: FIXTURE }), {
      orderSequencesContiguous: true,
      guardSequencesContiguous: true,
      duplicates: 0,
    }, caseId);
}

const CASE_RUNNERS = Object.freeze({
  "schema-constraints-and-triggers": schemaIntegrity,
  "two-worker-claim": twoWorkerClaim,
  "same-intent-creation-race": sameIntentCreationRace,
  "lease-restart": leaseRestart,
  "pre-dispatch-crash": preDispatchCrash,
  "post-dispatch-crash": postDispatchCrash,
  "unknown-outcome-user-block": unknownOutcomeUserBlock,
  "approved-reconciliation": approvedReconciliation,
  "persistent-kill-switches": persistentKillSwitches,
  "approval-consume-revoke-race": approvalConsumeRevokeRace,
  "first-guard-race": firstGuardRace,
  "absent-control-row-race": absentControlRowRace,
  "transaction-rollback-injection": transactionRollbackInjection,
  "bounded-skip-locked": boundedSkipLocked,
  "direct-sql-evidence-enforcement": directSqlEvidenceEnforcement,
  "contiguous-transition-sequences": contiguousTransitionSequences,
});

async function runRehearsal(executor, testCases) {
  assertExecutor(executor);
  const results = [];
  try {
    for (const testCase of testCases) {
      const runner = CASE_RUNNERS[testCase.id];
      if (!runner) throw new Error(`No ORO-4 rehearsal runner exists for ${testCase.id}.`);
      await runner(executor, testCase.id);
      results.push(Object.freeze({ id: testCase.id, status: "passed" }));
    }
  } finally {
    await executor.disconnect();
  }
  return Object.freeze(results);
}

module.exports = {
  CASE_RUNNERS,
  FIXTURE,
  REQUIRED_EXECUTOR_METHODS,
  assertExecutor,
  createBarrier,
  runRehearsal,
};
