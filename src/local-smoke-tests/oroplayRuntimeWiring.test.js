"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");

const {
  createOroplayTransferClient,
} = require("../game-provider-oroplay/oroplayProductionTransferClient");
const {
  buildAttemptProviderOrderNo,
} = require("../game-provider-oroplay/oroplayTransferIdentity");
const {
  createOroplayGovernedTransferDispatch,
} = require("../game-provider-oroplay/oroplayGovernedTransferDispatch");
const {
  createOroplayProductionComposition,
} = require("../game-provider-oroplay/oroplayProductionComposition");

const PROVIDER_ORDER_NO = `oro4_${"a".repeat(64)}`;
const BASE_URL = "https://offline.invalid/api";

function jsonResponse(payload, status = 200) {
  const text = JSON.stringify(payload);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name) => name.toLowerCase() === "content-length" ? String(Buffer.byteLength(text)) : null },
    body: null,
    text: async () => text,
  };
}

function createClient(transport, overrides = {}) {
  return createOroplayTransferClient({
    baseUrl: BASE_URL,
    clientId: "offline-client",
    clientSecret: "offline-credential",
    timeoutMs: 100,
    transport,
    ...overrides,
  });
}

test("uses only the approved Balance Transfer endpoint paths and methods", async () => {
  const calls = [];
  const responseByPath = {
    "/api/auth/createtoken": { token: "offline-auth" },
    "/api/user/create": { success: true },
    "/api/user/balance": { balance: "1.20" },
    "/api/user/deposit": { balance: "2.20" },
    "/api/user/withdraw": { success: true },
    "/api/user/withdraw-all": { success: true },
    "/api/user/balance-history": { history: [] },
    "/api/game/launch-url": { launchUrl: "https://offline.invalid/launch" },
  };
  const client = createClient(async (url, options) => {
    const parsed = new URL(url);
    calls.push([parsed.pathname, options.method]);
    return jsonResponse(responseByPath[parsed.pathname]);
  });

  await client.createToken();
  await client.createUser("offline-auth", "user-1");
  await client.getUserBalance("offline-auth", "user-1");
  await client.deposit("offline-auth", "user-1", "1.00", PROVIDER_ORDER_NO);
  await client.withdraw("offline-auth", "user-1", "1.00", PROVIDER_ORDER_NO);
  await client.withdrawAll("offline-auth", "user-1", PROVIDER_ORDER_NO);
  await client.getBalanceHistory("offline-auth", "user-1");
  await client.launchGame("offline-auth", "user-1", {
    vendorCode: "vendor-1",
    gameCode: "game-1",
    language: "en",
  });

  assert.deepEqual(calls, [
    ["/api/auth/createtoken", "POST"],
    ["/api/user/create", "POST"],
    ["/api/user/balance", "GET"],
    ["/api/user/deposit", "POST"],
    ["/api/user/withdraw", "POST"],
    ["/api/user/withdraw-all", "POST"],
    ["/api/user/balance-history", "GET"],
    ["/api/game/launch-url", "POST"],
  ]);
});

test("never retries a mutation after transport ambiguity", async () => {
  let calls = 0;
  const client = createClient(async () => {
    calls += 1;
    throw new Error("offline transport ambiguity");
  });

  await assert.rejects(
    client.deposit("offline-auth", "user-1", "1.00", PROVIDER_ORDER_NO),
    (error) => error.classification === "unknown_outcome" && error.code === "transport_error"
  );
  assert.equal(calls, 1);
});

test("classifies a mutation HTTP failure as an unknown outcome without retry", async () => {
  let calls = 0;
  const client = createClient(async () => {
    calls += 1;
    return jsonResponse({ message: "offline provider failure" }, 503);
  });

  await assert.rejects(
    client.deposit("offline-auth", "user-1", "1.00", PROVIDER_ORDER_NO),
    (error) => error.classification === "unknown_outcome" &&
      error.code === "provider_http_error" &&
      error.httpStatus === 503
  );
  assert.equal(calls, 1);
});

test("retries only the explicitly safe balance read", async () => {
  let balanceCalls = 0;
  const balanceClient = createClient(async () => {
    balanceCalls += 1;
    if (balanceCalls === 1) throw new Error("offline read failure");
    return jsonResponse({ balance: "5.00" });
  });
  assert.equal((await balanceClient.getUserBalance("offline-auth", "user-1")).balance, "5.00");
  assert.equal(balanceCalls, 2);

  let historyCalls = 0;
  const historyClient = createClient(async () => {
    historyCalls += 1;
    throw new Error("offline history failure");
  });
  await assert.rejects(
    historyClient.getBalanceHistory("offline-auth", "user-1"),
    (error) => error.classification === "retryable_read_only"
  );
  assert.equal(historyCalls, 1);
});

test("preserves exact decimal request text and rejects Number money", async () => {
  const bodies = [];
  const client = createClient(async (_url, options) => {
    bodies.push(JSON.parse(options.body));
    return jsonResponse({ balance: "9999999999999999.99" });
  });

  await client.deposit(
    "offline-auth",
    "user-1",
    "9999999999999999.99",
    PROVIDER_ORDER_NO
  );
  assert.equal(bodies[0].amount, "9999999999999999.99");
  assert.equal(bodies[0].orderNo, PROVIDER_ORDER_NO);

  assert.throws(
    () => client.deposit("offline-auth", "user-1", 0.1, PROVIDER_ORDER_NO),
    /must not use Number/
  );
  assert.equal(bodies.length, 1);
});

test("fails closed when a mutation response lacks its required acknowledgement", async () => {
  const client = createClient(async () => jsonResponse({ message: "created" }));
  await assert.rejects(
    client.createUser("offline-auth", "user-1"),
    (error) => error.classification === "unknown_outcome" && error.code === "invalid_response"
  );
});

test("derives stable attempt identity and separates new attempts", () => {
  const intent = {
    siteId: "site-1",
    userId: "user-1",
    operation: "deposit",
    businessReference: "business-1",
    amount: "10.00",
    currency: "THB",
    approvalDigest: "b".repeat(64),
  };
  const first = buildAttemptProviderOrderNo(intent, 1);
  assert.equal(buildAttemptProviderOrderNo(intent, 1), first);
  assert.notEqual(buildAttemptProviderOrderNo(intent, 2), first);
  assert.match(first, /^oro4_[a-f0-9]{64}$/);
});

test("dispatches only after governance and persists durable uncertainty", async () => {
  const events = [];
  const order = {
    id: "order-1",
    siteId: "site-1",
    userId: "user-1",
    operation: "deposit",
    amount: "10.00",
  };
  const attempt = {
    id: "attempt-1",
    orderId: order.id,
    claimToken: "claim-1",
    providerOrderNo: PROVIDER_ORDER_NO,
  };
  let forwardedOrderNo;
  const dispatch = createOroplayGovernedTransferDispatch({
    authorizeRuntime() {
      events.push("runtime_gate_allowed");
    },
    claimService: {
      async markDispatchStarted(input) {
        events.push("boundary_entered");
        await input.authorize({ tx: {}, siteId: order.siteId, operation: order.operation });
        events.push("dispatch_started_persisted");
        return { order, attempt };
      },
      async markUnknownOutcome(input) {
        events.push("unknown_outcome_persisted");
        assert.equal(input.sourceCode, "provider_acknowledgement");
        return {
          orderId: order.id,
          attemptId: attempt.id,
          providerOrderNo: attempt.providerOrderNo,
          orderState: "unknown_outcome",
          reconciliationRequired: true,
        };
      },
    },
    killSwitchService: {
      async assertTransferAllowed() {
        events.push("kill_switch_allowed");
      },
    },
    client: {
      async deposit(_token, _userId, _amount, providerOrderNo) {
        events.push("provider_transport");
        forwardedOrderNo = providerOrderNo;
        return { httpStatus: 200 };
      },
      async withdraw() {
        throw new Error("not used");
      },
    },
  });

  const result = await dispatch.dispatch({
    order,
    attempt,
    claimToken: attempt.claimToken,
    actor: "worker-1",
    token: "offline-auth",
  });

  assert.deepEqual(events, [
    "runtime_gate_allowed",
    "boundary_entered",
    "kill_switch_allowed",
    "dispatch_started_persisted",
    "provider_transport",
    "unknown_outcome_persisted",
  ]);
  assert.equal(forwardedOrderNo, attempt.providerOrderNo);
  assert.equal(result.providerAcknowledged, true);
  assert.equal(result.reconciliationRequired, true);
});

test("never mutates a second time after a crash following provider acknowledgement", async () => {
  const order = {
    id: "order-crash",
    siteId: "site-1",
    userId: "user-1",
    operation: "deposit",
    amount: "10.00",
  };
  const attempt = {
    id: "attempt-crash",
    orderId: order.id,
    claimToken: "claim-crash",
    providerOrderNo: PROVIDER_ORDER_NO,
  };
  let durableState = "claimed";
  let providerMutationCalls = 0;

  function createRestartedDispatch() {
    return createOroplayGovernedTransferDispatch({
      authorizeRuntime() {},
      claimService: {
        async markDispatchStarted() {
          if (durableState !== "claimed") {
            throw new Error("only a claimed attempt may cross the dispatch boundary.");
          }
          durableState = "dispatch_started";
          return { order, attempt };
        },
        async markUnknownOutcome() {
          throw new Error("simulated process termination before uncertainty persistence");
        },
      },
      killSwitchService: { async assertTransferAllowed() {} },
      client: {
        async deposit() {
          providerMutationCalls += 1;
          return { httpStatus: 200 };
        },
        async withdraw() {
          throw new Error("not used");
        },
      },
    });
  }

  await assert.rejects(
    createRestartedDispatch().dispatch({
      order,
      attempt,
      claimToken: attempt.claimToken,
      actor: "worker-1",
      token: "offline-auth",
    }),
    /simulated process termination/
  );
  assert.equal(durableState, "dispatch_started");
  assert.equal(providerMutationCalls, 1);

  await assert.rejects(
    createRestartedDispatch().dispatch({
      order,
      attempt,
      claimToken: attempt.claimToken,
      actor: "worker-2",
      token: "offline-auth",
    }),
    /only a claimed attempt/
  );
  assert.equal(providerMutationCalls, 1);
});

test("persists ambiguous provider failure before returning", async () => {
  const events = [];
  const order = {
    id: "order-1",
    siteId: "site-1",
    userId: "user-1",
    operation: "withdraw",
    amount: "10.00",
  };
  const attempt = {
    id: "attempt-1",
    orderId: order.id,
    claimToken: "claim-1",
    providerOrderNo: PROVIDER_ORDER_NO,
  };
  const dispatch = createOroplayGovernedTransferDispatch({
    authorizeRuntime() {},
    claimService: {
      async markDispatchStarted() {
        events.push("dispatch_started_persisted");
        return { order, attempt };
      },
      async markUnknownOutcome(input) {
        events.push("unknown_outcome_persisted");
        assert.equal(input.classification, "unknown_outcome");
        assert.equal(input.sourceCode, "provider_call_error");
        return { reconciliationRequired: true };
      },
    },
    killSwitchService: { async assertTransferAllowed() {} },
    client: {
      async deposit() {
        throw new Error("not used");
      },
      async withdraw() {
        events.push("provider_transport");
        const error = new Error("ambiguous");
        error.classification = "unknown_outcome";
        throw error;
      },
    },
  });

  const result = await dispatch.dispatch({
    order,
    attempt,
    claimToken: attempt.claimToken,
    actor: "worker-1",
    token: "offline-auth",
  });
  assert.deepEqual(events, [
    "dispatch_started_persisted",
    "provider_transport",
    "unknown_outcome_persisted",
  ]);
  assert.equal(result.providerAcknowledged, false);
  assert.equal(result.reconciliationRequired, true);
});

test("kill-switch denial prevents provider transport", async () => {
  let transportCalls = 0;
  let unknownWrites = 0;
  const order = {
    id: "order-1",
    siteId: "site-1",
    userId: "user-1",
    operation: "deposit",
    amount: "10.00",
  };
  const attempt = {
    id: "attempt-1",
    orderId: order.id,
    claimToken: "claim-1",
    providerOrderNo: PROVIDER_ORDER_NO,
  };
  const dispatch = createOroplayGovernedTransferDispatch({
    authorizeRuntime() {},
    claimService: {
      async markDispatchStarted(input) {
        await input.authorize({ tx: {}, siteId: order.siteId, operation: order.operation });
        return { order, attempt };
      },
      async markUnknownOutcome() {
        unknownWrites += 1;
      },
    },
    killSwitchService: {
      async assertTransferAllowed() {
        throw new Error("transfers blocked");
      },
    },
    client: {
      async deposit() {
        transportCalls += 1;
      },
      async withdraw() {
        transportCalls += 1;
      },
    },
  });

  await assert.rejects(
    dispatch.dispatch({
      order,
      attempt,
      claimToken: attempt.claimToken,
      actor: "worker-1",
      token: "offline-auth",
    }),
    /transfers blocked/
  );
  assert.equal(transportCalls, 0);
  assert.equal(unknownWrites, 0);
});

test("production composition fails closed without generated persistence or SQL support", () => {
  const dependencies = {
    client: { deposit() {}, withdraw() {} },
    authoritativeHistory: { async fetch() {} },
  };
  assert.throws(
    () => createOroplayProductionComposition({ ...dependencies }),
    /generated Prisma persistence is required/
  );
  assert.throws(
    () => createOroplayProductionComposition({
      ...dependencies,
      prisma: { async $transaction() {} },
    }),
    /compatible SQL tag must be injected/
  );
});

test("production composition safety gate denies dispatch before persistence or transport", async () => {
  let transactions = 0;
  let transportCalls = 0;
  const sql = (strings, ...values) => ({ strings, values });
  const composition = createOroplayProductionComposition({
    prisma: {
      async $transaction() {
        transactions += 1;
        throw new Error("production safety gate was bypassed");
      },
    },
    sql,
    client: {
      async deposit() {
        transportCalls += 1;
      },
      async withdraw() {
        transportCalls += 1;
      },
    },
    authoritativeHistory: { async fetch() {} },
  });

  await assert.rejects(
    composition.dispatch.dispatch({}),
    /OroPlay transfer persistence gate blocked: runtimeEnabled is forbidden/
  );
  assert.equal(transactions, 0);
  assert.equal(transportCalls, 0);
});
