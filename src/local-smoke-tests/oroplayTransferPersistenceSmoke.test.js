"use strict";

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");

function createNetworkSentinel() {
  const http = require("node:http");
  const https = require("node:https");
  const net = require("node:net");
  const tls = require("node:tls");
  const dns = require("node:dns");
  const dgram = require("node:dgram");
  const calls = [];
  const replacements = [
    [http, "request"], [http, "get"], [https, "request"], [https, "get"],
    [net, "connect"], [net, "createConnection"], [tls, "connect"],
    [dns, "lookup"], [dns, "resolve"], [dgram, "createSocket"],
  ];
  const originals = replacements.map(([target, key]) => [target, key, target[key]]);
  for (const [target, key] of replacements) {
    target[key] = (...args) => {
      calls.push(key);
      throw new Error(`network sentinel blocked ${key}: ${String(args[0])}`);
    };
  }
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (...args) => {
    calls.push("fetch");
    throw new Error(`network sentinel blocked fetch: ${String(args[0])}`);
  };
  const originalLoad = Module._load;
  Module._load = function guardedLoad(request, parent, isMain) {
    const normalized = String(request).toLowerCase();
    if (
      normalized === "axios"
      || normalized === "undici"
      || normalized === "got"
      || normalized === "node-fetch"
      || normalized === "child_process"
      || normalized === "node:child_process"
      || /oroplay.*(?:production|provider).*client/.test(normalized)
    ) {
      calls.push(`require:${request}`);
      throw new Error(`network sentinel blocked module load: ${request}`);
    }
    return originalLoad.call(this, request, parent, isMain);
  };
  return {
    calls,
    restore() {
      Module._load = originalLoad;
      for (const [target, key, value] of originals) target[key] = value;
      globalThis.fetch = originalFetch;
    },
  };
}

const network = createNetworkSentinel();

const {
  buildApprovalEnvelopeDigest,
  buildProviderOrderNo,
  buildTransferIntentKey,
  minorUnitsToTransferAmount,
  normalizeTransferAmount,
} = require("../game-provider-oroplay/oroplayTransferIdentity");
const {
  OROPLAY_CLAIM_CANDIDATE_SCAN_LIMIT,
  OROPLAY_EXPIRED_PRE_DISPATCH_ATTEMPT_POLICY,
  OROPLAY_GATE1_PROOF_BOUNDARY,
  OROPLAY_ORDER_STATES,
  OROPLAY_ORDER_TRANSITIONS,
  OROPLAY_PROVIDER_ORDER_NO_LENGTH,
  OROPLAY_PROVIDER_ORDER_NO_PATTERN,
  OROPLAY_PROVIDER_ORDER_NO_PREFIX,
} = require("../game-provider-oroplay/oroplayTransferPersistence.constants");
const {
  validateAuthoritativeHistoryResult,
} = require("../game-provider-oroplay/oroplayAuthoritativeHistory.port");
const {
  createOroplayApprovalEnvelopeService,
  timingSafeDigestEqual,
} = require("../services/oroplayApprovalEnvelope.service");
const {
  sanitizeEvidence,
} = require("../services/oroplayExecutionEvidence.service");
const {
  appendOrderTransition,
  lockApprovalEnvelope,
  lockTransferControls,
  lockUserGuard,
} = require("../services/oroplayPersistenceTransaction");
const {
  createOroplayTransferOrderService,
} = require("../services/oroplayTransferOrder.service");
const {
  createOroplayTransferClaimService,
} = require("../services/oroplayTransferClaim.service");
const {
  createOroplayReconciliationService,
  deriveClassification,
  deriveConclusiveOutcome,
} = require("../services/oroplayReconciliation.service");
const {
  createOroplayKillSwitchService,
} = require("../services/oroplayKillSwitch.service");
const {
  CASE_RUNNERS,
  REQUIRED_EXECUTOR_METHODS,
} = require("../db-safety-tests/oroplayTransferPersistenceRehearsal");
const {
  GATE_2_VERIFICATION_STATUS,
  ORO4_TRANSFER_PERSISTENCE_CASES,
} = require("../db-safety-tests/oroplayTransferPersistencePlan");
const {
  assertLocalDisposableTarget,
} = require("../db-safety-tests/oroplayTransferPersistenceDbSuite");

function sql(strings, ...values) {
  return { text: strings.join("?"), values };
}

function collectJavaScriptFiles(root) {
  if (!fs.existsSync(root)) return [];
  return fs.readdirSync(root, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = path.join(root, entry.name);
    if (entry.isDirectory()) return collectJavaScriptFiles(entryPath);
    return entry.isFile() && entry.name.endsWith(".js") ? [entryPath] : [];
  });
}

function approvalInput(overrides = {}) {
  return {
    siteId: "site-1",
    userId: "user-1",
    operation: "deposit",
    businessReference: "credit-1",
    amount: "100.00",
    currency: "THB",
    authorizationLimits: { maxPreDispatchAttempts: 2 },
    approvedBy: "operator-1",
    issuedAt: new Date("2026-07-19T09:59:00.000Z"),
    expiresAt: new Date("2026-07-19T10:30:00.000Z"),
    ...overrides,
  };
}

test("ORO-4 Gate 1 persistence is deterministic and offline", async (suite) => {
  try {
    await suite.test("preserves exact THB decimal and BigInt boundaries", () => {
      assert.equal(normalizeTransferAmount("9999999999999999.99").toFixed(2), "9999999999999999.99");
      assert.equal(minorUnitsToTransferAmount(999999999999999999n).toFixed(2), "9999999999999999.99");
      assert.throws(() => normalizeTransferAmount("100.001"), /DECIMAL/);
      assert.throws(() => normalizeTransferAmount(100), /must not use Number/);
      assert.throws(() => normalizeTransferAmount({
        toString: () => "100.001",
        toFixed: () => "100.00",
      }), /DECIMAL/);
      assert.throws(() => minorUnitsToTransferAmount(1000000000000000000n), /DECIMAL|exceeds/);
    });

    await suite.test("binds approval and provider order identities to the exact intent", () => {
      const input = approvalInput();
      const digest = buildApprovalEnvelopeDigest(input);
      const intentKey = buildTransferIntentKey({ ...input, approvalDigest: digest });
      const providerOrderNo = buildProviderOrderNo({ ...input, approvalDigest: digest });
      assert.equal(digest, "8d09b6c3b603dd2223fe35a9e1345dfa6b413050b467766d44703ea9c2c4e370");
      assert.equal(intentKey, "ef499b2875626cec246055c32271cfa2ef1ca5038f13477ffd9b75d8df045ca0");
      assert.equal(providerOrderNo, "oro4_ef499b2875626cec246055c32271cfa2ef1ca5038f13477ffd9b75d8df045ca0");
      assert.equal(providerOrderNo.length, OROPLAY_PROVIDER_ORDER_NO_LENGTH);
      assert.equal(providerOrderNo.slice(0, OROPLAY_PROVIDER_ORDER_NO_PREFIX.length), OROPLAY_PROVIDER_ORDER_NO_PREFIX);
      assert.match(providerOrderNo, OROPLAY_PROVIDER_ORDER_NO_PATTERN);
      assert.equal(OROPLAY_CLAIM_CANDIDATE_SCAN_LIMIT, 25);
      assert.equal(OROPLAY_EXPIRED_PRE_DISPATCH_ATTEMPT_POLICY, "create_next_attempt");
      assert.notEqual(
        providerOrderNo,
        buildProviderOrderNo({ ...input, amount: "100.01", approvalDigest: digest })
      );
      assert(timingSafeDigestEqual(digest, digest));
      assert(!timingSafeDigestEqual(digest, `${digest}0`));
    });

    await suite.test("rejects future, expired, and excessive approval windows or limits", async () => {
      const created = [];
      const prisma = { oroplayApprovalEnvelope: { create: async (value) => (created.push(value.data), value.data) } };
      const service = createOroplayApprovalEnvelopeService(
        prisma,
        () => new Date("2026-07-19T10:00:00.000Z"),
        { sql }
      );
      await assert.rejects(service.create(approvalInput({
        issuedAt: new Date("2026-07-19T10:00:01.000Z"),
      })), /issuedAt <= now/);
      await assert.rejects(service.create(approvalInput({
        expiresAt: new Date("2026-07-19T10:00:00.000Z"),
      })), /issuedAt <= now/);
      await assert.rejects(service.create(approvalInput({
        authorizationLimits: { maxPreDispatchAttempts: 101 },
      })), /1 through 100/);
      const result = await service.create(approvalInput());
      assert.equal(result.currency, "THB");
      assert.equal(created.length, 1);
    });

    await suite.test("serializes order creation and consumes one approval exactly once", async () => {
      const input = approvalInput();
      const digest = buildApprovalEnvelopeDigest(input);
      const approval = {
        id: "approval-1",
        ...input,
        maxPreDispatchAttempts: 2,
        digest,
        use: null,
        revocation: null,
      };
      const state = {
        guard: { active: false, transitionSeq: 0 },
        order: null,
        uses: 0,
        transitions: [],
        approvalLocks: 0,
      };
      let tail = Promise.resolve();
      const tx = {
        $queryRaw: async (query) => {
          if (query.text.includes("pg_advisory_xact_lock")) return [];
          if (query.text.includes("kill_switches")) {
            return query.values[0] === "global" ? [{ scopeKey: "global", state: "open" }] : [];
          }
          if (query.text.includes("approval_envelopes")) {
            state.approvalLocks += 1;
            return [approval];
          }
          return query.text.includes("user_transfer_guards") ? [state.guard] : [];
        },
        oroplayUserTransferGuard: { upsert: async () => state.guard },
        oroplayTransferOrder: {
          findUnique: async () => state.order,
          create: async ({ data }) => (state.order = { id: "order-1", ...data }),
        },
        oroplayApprovalEnvelope: { findUnique: async () => approval },
        oroplayApprovalEnvelopeUse: {
          create: async ({ data }) => {
            state.uses += 1;
            assert.equal(data.id, state.order.approvalUseId);
            assert.equal(data.envelopeDigest, state.order.approvalDigest);
            return { ...data };
          },
        },
        oroplayTransferStateTransition: {
          create: async ({ data }) => (state.transitions.push(data), data),
        },
      };
      const prisma = {
        $transaction(callback) {
          const run = tail.then(() => callback(tx));
          tail = run.catch(() => undefined);
          return run;
        },
      };
      const service = createOroplayTransferOrderService(
        prisma,
        () => new Date("2026-07-19T10:00:00.000Z"),
        { sql }
      );
      const request = { ...input, approvalDigest: digest, actor: "operator-1" };
      const [first, replay] = await Promise.all([
        service.createFromApproval(request),
        service.createFromApproval(request),
      ]);
      assert.equal(first.replay, false);
      assert.equal(replay.replay, true);
      assert.equal(state.uses, 1);
      assert.equal(state.approvalLocks, 1);
      assert.deepEqual(state.transitions.map((item) => item.toState), ["approved"]);

      const canonicalOrderNo = state.order.orderNo;
      state.order.orderNo = `oro4_${"0".repeat(64)}`;
      await assert.rejects(
        service.createFromApproval(request),
        /replay conflicts with the persisted canonical intent/
      );
      state.order.orderNo = canonicalOrderNo;
      state.guard.active = true;
      state.guard.orderId = "blocking-order";
      await assert.rejects(
        service.createFromApproval(request),
        /unresolved OroPlay transfer outcome/
      );
      assert.equal(state.uses, 1);
      assert.equal(state.transitions.length, 1);
    });

    await suite.test("locks the approval envelope row before revocation arbitration", async () => {
      const input = approvalInput();
      const digest = buildApprovalEnvelopeDigest(input);
      const envelope = { id: "approval-1", ...input, digest, use: null };
      const events = [];
      const tx = {
        $queryRaw: async (query) => {
          if (query.text.includes("pg_advisory_xact_lock")) {
            events.push(["advisory", query.values[0]]);
            return [];
          }
          if (query.text.includes("approval_envelopes")) {
            events.push(["row-lock", query.values[0]]);
            return [envelope];
          }
          throw new Error("unexpected query");
        },
        oroplayApprovalEnvelope: { findUnique: async () => envelope },
        oroplayApprovalEnvelopeRevocation: {
          create: async ({ data }) => {
            events.push(["revoke", data.envelopeId]);
            return { id: "revocation-1", ...data };
          },
        },
      };
      const service = createOroplayApprovalEnvelopeService(
        { $transaction: (callback) => callback(tx) },
        () => new Date("2026-07-19T10:00:00.000Z"),
        { sql }
      );
      await service.revoke({ digest, revokedBy: "operator-1", reasonCode: "operator_cancelled" });
      assert.deepEqual(events, [
        ["advisory", `approval:${digest}`],
        ["row-lock", digest],
        ["revoke", "approval-1"],
      ]);
    });

    await suite.test("denies a kill-switch race before claim or transport authorization", async () => {
      const order = {
        id: "order-1", siteId: "site-1", userId: "user-1", operation: "deposit",
        state: "approved", version: 1, transitionSeq: 1, maxPreDispatchAttempts: 2,
      };
      let attempts = 0;
      const tx = {
        $queryRaw: async (query) => {
          if (query.text.includes("transfer_orders")) return [order];
          if (query.text.includes("kill_switches")) {
            const key = query.values[0];
            if (key === "global") return [{ scopeKey: key, state: "open" }];
            if (key === "site:site-1") return [{ scopeKey: key, state: "blocked" }];
            return [];
          }
          return [];
        },
        oroplayTransferAttempt: {
          findFirst: async () => null,
          create: async () => { attempts += 1; },
        },
      };
      const prisma = { $transaction: (callback) => callback(tx) };
      const service = createOroplayTransferClaimService(prisma, () => new Date(), { sql });
      await assert.rejects(
        service.claimNextTransferOrder({ workerId: "worker-1", leaseMs: 1000 }),
        /blocked by kill switch/
      );
      assert.equal(attempts, 0);
    });

    await suite.test("locks durable user coordination before evaluating an active guard", async () => {
      const events = [];
      const tx = {
        $queryRaw: async (query) => {
          events.push(query.text.includes("pg_advisory") ? "advisory" : "row-lock");
          return query.text.includes("user_transfer_guards")
            ? [{ active: true, orderId: "unknown-1", transitionSeq: 4 }]
            : [];
        },
        oroplayUserTransferGuard: {
          upsert: async () => { events.push("upsert"); },
        },
      };
      const guard = await lockUserGuard(tx, sql, "site-1", "user-1");
      assert.equal(guard.active, true);
      assert.deepEqual(events, ["advisory", "upsert", "row-lock"]);
    });

    await suite.test("claims exactly once across a simulated restart and returns transport denied", async () => {
      const state = {
        order: {
          id: "order-1", siteId: "site-1", userId: "user-1", operation: "withdraw",
          businessReference: "withdrawal-1", amount: "100.00", currency: "THB",
          approvalDigest: "a".repeat(64),
          state: "approved", version: 1, transitionSeq: 1, maxPreDispatchAttempts: 2,
        },
        guard: { active: false, transitionSeq: 0 },
        attempts: [],
        transitions: [],
      };
      const tx = {
        $queryRaw: async (query) => {
          if (query.text.includes("transfer_orders") && query.text.includes('state" = \'approved\'')) {
            return state.order.state === "approved" ? [{ ...state.order }] : [];
          }
          if (query.text.includes("transfer_orders")) return [{ ...state.order }];
          if (query.text.includes("kill_switches")) {
            const key = query.values[0];
            return key === "global" ? [{ scopeKey: "global", state: "open" }] : [];
          }
          if (query.text.includes("user_transfer_guards")) return [state.guard];
          return [];
        },
        oroplayUserTransferGuard: { upsert: async () => state.guard },
        oroplayTransferAttempt: {
          findFirst: async () => state.attempts.at(-1) || null,
          create: async ({ data }) => {
            const attempt = { id: `attempt-${state.attempts.length + 1}`, ...data };
            state.attempts.push(attempt);
            return attempt;
          },
        },
        oroplayTransferOrder: {
          update: async ({ data }) => {
            state.order = {
              ...state.order,
              state: data.state,
              version: state.order.version + 1,
              transitionSeq: data.transitionSeq,
            };
            return { ...state.order };
          },
        },
        oroplayTransferStateTransition: {
          create: async ({ data }) => (state.transitions.push(data), data),
        },
      };
      const prisma = { $transaction: (callback) => callback(tx) };
      const firstProcess = createOroplayTransferClaimService(prisma, () => new Date("2026-07-19T10:00:00Z"), {
        sql, tokenFactory: () => "claim-1",
      });
      const claimed = await firstProcess.claimNext({ workerId: "worker-1", leaseMs: 1000 });
      const restartedProcess = createOroplayTransferClaimService(prisma, () => new Date("2026-07-19T10:00:00Z"), {
        sql, tokenFactory: () => "claim-2",
      });
      assert.equal(await restartedProcess.claimNext({ workerId: "worker-2", leaseMs: 1000 }), null);
      assert.equal(state.attempts.length, 1);
      assert.equal(claimed.dispatchAuthorized, false);
      assert.equal(claimed.providerTransportEnabled, false);
      assert.deepEqual(state.transitions.map((item) => item.toState), ["claimed"]);
    });

    await suite.test("rolls back projection when transition append fails", async () => {
      const initial = { id: "order-1", state: "approved", version: 1, transitionSeq: 1 };
      const persistent = { order: { ...initial } };
      const prisma = {
        async $transaction(callback) {
          const working = { order: { ...persistent.order } };
          const tx = {
            oroplayTransferOrder: {
              update: async ({ data }) => {
                working.order = {
                  ...working.order,
                  state: data.state,
                  version: working.order.version + 1,
                  transitionSeq: data.transitionSeq,
                };
                return working.order;
              },
            },
            oroplayTransferStateTransition: {
              create: async () => { throw new Error("append failed"); },
            },
          };
          const result = await callback(tx);
          persistent.order = working.order;
          return result;
        },
      };
      await assert.rejects(
        prisma.$transaction((tx) => appendOrderTransition(tx, {
          order: initial, toState: "claimed", reasonCode: "claim", actor: "worker",
        })),
        /append failed/
      );
      assert.deepEqual(persistent.order, initial);
    });

    await suite.test("requires claimed -> dispatch_started -> unknown_outcome", () => {
      const historicalMigrationBytes = fs.readFileSync(
        path.join(__dirname, "../../prisma/migrations/20260719000000_oro4_transfer_persistence/migration.sql")
      );
      const migration = historicalMigrationBytes.toString("utf8");
      assert.equal(
        crypto.createHash("sha256").update(historicalMigrationBytes).digest("hex"),
        "c8c8c394376bb4c9ee6f3b0b4f1f7eda17f254834128d714714042799a52c4fa",
        "issued OroPlay migration history must remain byte-for-byte immutable"
      );
      assert.match(migration, /"fromState" = 'claimed' AND "toState" IN \('approved','dispatch_started'\)/);
      assert.match(migration, /"fromState" = 'dispatch_started' AND "toState" = 'unknown_outcome'/);
      assert.doesNotMatch(migration, /"fromState" = 'claimed' AND "toState" = 'unknown_outcome'/);
      assert.match(migration, /"fromState" = 'open' AND "toState" IN \('open','resolved_success','resolved_rejected'\)/);
    });

    await suite.test("atomically persists dispatch boundary, evidence, and durable guard", async () => {
      const initial = {
        order: {
          id: "order-1", siteId: "site-1", userId: "user-1", operation: "deposit",
          state: "claimed", version: 2, transitionSeq: 2,
        },
        attempt: {
          id: "attempt-1", orderId: "order-1", attemptNo: 1, state: "claimed",
          providerOrderNo: `oro4_${"b".repeat(64)}`,
          claimToken: "claim-1", leaseExpiresAt: new Date("2026-07-19T10:01:00Z"),
          dispatchStartedAt: null, unknownOutcomeAt: null,
        },
        guard: { active: false, orderId: null, transitionSeq: 0 },
        transitions: [],
        evidence: [],
      };

      async function run(persistent, failAt = null) {
        const working = structuredClone(persistent);
        const tx = {
          $queryRaw: async (query) => {
            if (query.text.includes("pg_advisory_xact_lock")) return [];
            if (query.text.includes("kill_switches")) {
              return query.values[0] === "global" ? [{ scopeKey: "global", state: "open" }] : [];
            }
            if (query.text.includes("user_transfer_guards")) return [working.guard];
            if (query.text.includes("transfer_orders")) return [working.order];
            if (query.text.includes("transfer_attempts")) return [working.attempt];
            throw new Error("unexpected query");
          },
          oroplayUserTransferGuard: {
            upsert: async () => working.guard,
            update: async ({ data }) => {
              if (failAt === "guard") throw new Error("guard update failed");
              Object.assign(working.guard, data);
              return working.guard;
            },
          },
          oroplayTransferOrder: {
            findUnique: async () => working.order,
            update: async ({ data }) => {
              working.order.state = data.state;
              working.order.version += 1;
              working.order.transitionSeq = data.transitionSeq;
              return { ...working.order };
            },
          },
          oroplayTransferAttempt: {
            update: async ({ data }) => (Object.assign(working.attempt, data), { ...working.attempt }),
          },
          oroplayTransferStateTransition: {
            create: async ({ data }) => (working.transitions.push(data), data),
          },
          oroplayExecutionEvidence: {
            findFirst: async () => working.evidence.at(-1) || null,
            create: async ({ data }) => {
              if (failAt === "evidence") throw new Error("evidence append failed");
              working.evidence.push(data);
              return data;
            },
          },
        };
        const prisma = {
          async $transaction(callback) {
            const result = await callback(tx);
            Object.assign(persistent, working);
            return result;
          },
        };
        return createOroplayTransferClaimService(
          prisma,
          () => new Date("2026-07-19T10:00:00Z"),
          { sql }
        ).markDispatchStartedUnknown({
          orderId: "order-1",
          attemptId: "attempt-1",
          claimToken: "claim-1",
          actor: "worker-1",
        });
      }

      const successful = structuredClone(initial);
      const result = await run(successful);
      assert.equal(result.orderState, "unknown_outcome");
      assert.equal(successful.attempt.state, "unknown_outcome");
      assert.equal(successful.guard.active, true);
      assert.deepEqual(
        successful.transitions.map((item) => item.toState),
        ["dispatch_started", "unknown_outcome"]
      );
      assert.deepEqual(successful.evidence.map((item) => [item.sequence, item.kind, item.statusCode]), [
        [1, "dispatch_boundary", "dispatch_started"],
        [2, "provider_response", "unknown_outcome"],
      ]);

      const evidenceFailure = structuredClone(initial);
      await assert.rejects(run(evidenceFailure, "evidence"), /evidence append failed/);
      assert.deepEqual(evidenceFailure, initial);

      const guardFailure = structuredClone(initial);
      await assert.rejects(run(guardFailure, "guard"), /guard update failed/);
      assert.deepEqual(guardFailure, initial);
    });

    await suite.test("recovers an expired dispatch exactly once and keeps its guard active", async () => {
      const providerOrderNo = `oro4_${"a".repeat(64)}`;
      const initial = {
        guard: {
          siteId: "site-1",
          userId: "user-1",
          orderId: "order-1",
          active: true,
          reasonCode: "dispatch_started",
          transitionSeq: 1,
        },
        order: {
          id: "order-1",
          siteId: "site-1",
          userId: "user-1",
          state: "dispatch_started",
          version: 3,
          transitionSeq: 3,
        },
        attempt: {
          id: "attempt-1",
          orderId: "order-1",
          attemptNo: 1,
          state: "dispatch_started",
          providerOrderNo,
          dispatchStartedAt: new Date("2026-07-19T09:59:00.000Z"),
          leaseExpiresAt: new Date("2026-07-19T10:00:00.000Z"),
        },
        transitions: [],
        evidence: [],
      };
      const persistent = structuredClone(initial);
      let transactionQueue = Promise.resolve();
      const prisma = {
        oroplayTransferOrder: {
          findUnique: async () => persistent.order,
        },
        oroplayTransferAttempt: {
          findFirst: async () => ({ id: persistent.attempt.id }),
        },
        $transaction: async (callback) => {
          const previous = transactionQueue;
          let release;
          transactionQueue = new Promise((resolve) => {
            release = resolve;
          });
          await previous;
          const tx = {
            $queryRaw: async (query) => {
              if (query.text.includes("oroplay_user_transfer_guards")) return [persistent.guard];
              if (query.text.includes("oroplay_transfer_orders")) return [persistent.order];
              if (query.text.includes("oroplay_transfer_attempts")) return [persistent.attempt];
              return [];
            },
            oroplayTransferOrder: {
              findUnique: async () => persistent.order,
              update: async ({ data }) => {
                persistent.order = {
                  ...persistent.order,
                  state: data.state,
                  transitionSeq: data.transitionSeq,
                  version: persistent.order.version + 1,
                };
                return persistent.order;
              },
            },
            oroplayTransferAttempt: {
              findFirst: async () => ({ id: persistent.attempt.id }),
              update: async ({ data }) => {
                persistent.attempt = { ...persistent.attempt, ...data };
                return persistent.attempt;
              },
            },
            oroplayTransferStateTransition: {
              create: async ({ data }) => (persistent.transitions.push(data), data),
            },
            oroplayExecutionEvidence: {
              findFirst: async () => (
                persistent.evidence.length
                  ? { sequence: persistent.evidence.at(-1).sequence }
                  : null
              ),
              create: async ({ data }) => (persistent.evidence.push(data), data),
            },
            oroplayUserTransferGuard: {
              upsert: async () => persistent.guard,
              update: async ({ data }) => {
                persistent.guard = { ...persistent.guard, ...data };
                return persistent.guard;
              },
            },
          };
          try {
            return await callback(tx);
          } finally {
            release();
          }
        },
      };

      const beforeExpiry = createOroplayTransferClaimService(
        prisma,
        () => new Date("2026-07-19T09:59:59.999Z"),
        { sql }
      );
      await assert.rejects(
        beforeExpiry.recoverStaleDispatchStarted({ orderId: "order-1", actor: "reconciler-1" }),
        /only an expired persisted dispatch can be recovered/
      );
      assert.deepEqual(persistent, initial);

      const afterExpiry = createOroplayTransferClaimService(
        prisma,
        () => new Date("2026-07-19T10:00:00.001Z"),
        { sql }
      );
      const recovered = await Promise.all([
        afterExpiry.recoverStaleDispatchStarted({ orderId: "order-1", actor: "reconciler-1" }),
        afterExpiry.recoverStaleDispatchStarted({ orderId: "order-1", actor: "reconciler-2" }),
      ]);
      assert.equal(recovered.filter((result) => result.recovered).length, 1);
      assert.equal(persistent.order.state, "unknown_outcome");
      assert.equal(persistent.attempt.state, "unknown_outcome");
      assert.equal(persistent.transitions.length, 1);
      assert.equal(persistent.evidence.length, 1);
      assert.ok(recovered.every((result) => result.providerOrderNo === providerOrderNo));
      assert.equal(persistent.attempt.providerOrderNo, providerOrderNo);
      assert.equal(persistent.guard.active, true);
      assert.equal(persistent.guard.orderId, "order-1");
      assert.equal(persistent.guard.reasonCode, "unknown_outcome");
      assert.equal(
        (await afterExpiry.recoverStaleDispatchStarted({
          orderId: "order-1",
          actor: "reconciler-3",
        })).recovered,
        false
      );
      assert.equal(persistent.transitions.length, 1);
      assert.equal(persistent.evidence.length, 1);
    });

    await suite.test("enforces the complete declared transition matrix before writes", async () => {
      for (const fromState of OROPLAY_ORDER_STATES) {
        for (const toState of OROPLAY_ORDER_STATES) {
          let writes = 0;
          const tx = {
            oroplayTransferOrder: {
              update: async ({ data }) => {
                writes += 1;
                return { state: data.state, version: 2, transitionSeq: data.transitionSeq };
              },
            },
            oroplayTransferStateTransition: {
              create: async () => {
                writes += 1;
              },
            },
          };
          const operation = appendOrderTransition(tx, {
            order: {
              id: "order-1",
              siteId: "site-1",
              userId: "user-1",
              state: fromState,
              version: 1,
              transitionSeq: 1,
            },
            toState,
            reasonCode: "matrix_test",
            actor: "test",
          });
          if (OROPLAY_ORDER_TRANSITIONS[fromState].includes(toState)) {
            await operation;
            assert.equal(writes, 2, `${fromState} -> ${toState}`);
          } else {
            await assert.rejects(operation, /Invalid ORO-4 order transition/);
            assert.equal(writes, 0, `${fromState} -> ${toState}`);
          }
        }
      }
    });

    await suite.test("keeps unavailable and ambiguous reconciliation fail closed", () => {
      const order = { orderNo: "oro4_order", amount: "100.00", currency: "THB" };
      const unavailable = validateAuthoritativeHistoryResult({
        status: "unavailable",
        reasonCode: "authoritative_history_unavailable",
      });
      assert.equal(
        deriveClassification(order, "oro4_order", unavailable),
        "authoritative_history_unavailable"
      );
      const duplicate = validateAuthoritativeHistoryResult({
        status: "available",
        records: [
          { providerOrderNo: "oro4_order", outcome: "succeeded", amount: "100", currency: "THB", evidenceHash: "a".repeat(64) },
          { providerOrderNo: "oro4_order", outcome: "succeeded", amount: "100", currency: "THB", evidenceHash: "b".repeat(64) },
        ],
      });
      assert.equal(deriveClassification(order, "oro4_order", duplicate), "duplicate_provider_order");
      assert.throws(
        () => deriveConclusiveOutcome("duplicate_provider_order"),
        /evidence is not conclusive/
      );
      assert.throws(
        () => deriveConclusiveOutcome("authoritative_history_unavailable"),
        /guard must remain open/
      );
      assert.equal(deriveConclusiveOutcome("matched_success"), "succeeded");
      assert.equal(deriveConclusiveOutcome("matched_rejected"), "rejected");
      assert.throws(() => validateAuthoritativeHistoryResult({
        status: "available",
        records: [{ providerOrderNo: "oro4_order", outcome: "succeeded", amount: "NaN", currency: "THB", evidenceHash: "a".repeat(64) }],
      }), /DECIMAL/);
    });

    await suite.test("refreshes ambiguous evidence before approved terminal resolution", async () => {
      const persistent = {
        order: {
          id: "order-1", siteId: "site-1", userId: "user-1", provider: "oroplay",
          orderNo: "oro4_order", amount: "100.00", currency: "THB",
          state: "unknown_outcome", version: 4, transitionSeq: 4,
        },
        attempt: {
          id: "attempt-1", orderId: "order-1", attemptNo: 1, state: "unknown_outcome",
          providerOrderNo: `oro4_${"d".repeat(64)}`,
        },
        case: {
          id: "case-1", orderId: "order-1", evidenceId: "evidence-1",
          classification: "duplicate_provider_order", state: "open", version: 1, transitionSeq: 1,
        },
        guard: {
          siteId: "site-1", userId: "user-1", orderId: "order-1", active: true, transitionSeq: 1,
        },
        decision: null,
        evidence: [],
        orderTransitions: [],
        caseTransitions: [],
      };
      const prisma = {
        async $transaction(callback) {
          const working = structuredClone(persistent);
          const tx = {
            $queryRaw: async (query) => {
              if (query.text.includes("oroplay_reconciliation_cases")) return [working.case];
              if (query.text.includes("oroplay_transfer_orders")) return [working.order];
              if (query.text.includes("oroplay_transfer_attempts")) return [working.attempt];
              if (query.text.includes("pg_advisory")) return [];
              if (query.text.includes("oroplay_user_transfer_guards")) return [working.guard];
              return [];
            },
            oroplayReconciliationCase: {
              findFirst: async ({ where }) => (
                where.id?.not ? null : { id: working.case.id }
              ),
              findUnique: async () => ({ ...working.case, order: working.order, evidence: {} }),
              update: async ({ data }) => {
                working.case = {
                  ...working.case,
                  ...data,
                  version: working.case.version + 1,
                };
                return working.case;
              },
            },
            oroplayReconciliationResolutionDecision: {
              findFirst: async () => working.decision,
              findUnique: async ({ where }) => (
                where.caseId || where.id ? working.decision : null
              ),
              create: async ({ data }) => {
                working.decision = { id: "decision-1", ...data };
                return working.decision;
              },
            },
            oroplayAuthoritativeHistoryEvidence: {
              create: async ({ data }) => {
                const evidence = { id: `evidence-${working.evidence.length + 2}`, ...data };
                working.evidence.push(evidence);
                return evidence;
              },
            },
            oroplayReconciliationTransition: {
              create: async ({ data }) => (working.caseTransitions.push(data), data),
            },
            oroplayTransferAttempt: {
              findFirst: async () => working.attempt,
              update: async ({ data }) => {
                working.attempt = { ...working.attempt, ...data };
                return working.attempt;
              },
            },
            oroplayTransferOrder: {
              findUnique: async () => working.order,
              update: async ({ data }) => {
                working.order = {
                  ...working.order,
                  state: data.state,
                  transitionSeq: data.transitionSeq,
                  version: working.order.version + 1,
                };
                return working.order;
              },
            },
            oroplayTransferStateTransition: {
              create: async ({ data }) => (working.orderTransitions.push(data), data),
            },
            oroplayUserTransferGuard: {
              upsert: async () => working.guard,
              update: async ({ data }) => {
                working.guard = { ...working.guard, ...data };
                return working.guard;
              },
            },
          };
          const result = await callback(tx);
          Object.assign(persistent, working);
          return result;
        },
      };
      const reconciliationEvents = [];
      const service = createOroplayReconciliationService(
        prisma,
        {
          fetch: async () => {
            reconciliationEvents.push("authoritative_inquiry");
            return {
              status: "available",
              records: [{
                providerOrderNo: `oro4_${"d".repeat(64)}`,
                outcome: "succeeded",
                amount: "100.00",
                currency: "THB",
                evidenceHash: "c".repeat(64),
              }],
            };
          },
        },
        () => new Date("2026-07-19T10:00:00.000Z"),
        {
          sql,
          recoverStaleDispatchStarted: async () => {
            reconciliationEvents.push("stale_recovery");
          },
        }
      );

      await service.reconcile("order-1", "reconciler-1");
      assert.deepEqual(reconciliationEvents, ["stale_recovery", "authoritative_inquiry"]);
      assert.equal(persistent.case.classification, "matched_success");
      assert.equal(persistent.case.state, "open");
      assert.equal(persistent.case.transitionSeq, 2);
      assert.equal(persistent.caseTransitions.at(-1).fromState, "open");
      assert.equal(persistent.caseTransitions.at(-1).toState, "open");
      await service.approveResolutionDecision({
        caseId: "case-1",
        outcome: "succeeded",
        approvedBy: "reviewer-1",
        reasonCode: "matched_success",
      });
      await service.resolve({ caseId: "case-1", decisionId: "decision-1", actor: "reviewer-1" });
      assert.equal(persistent.case.state, "resolved_success");
      assert.equal(persistent.order.state, "succeeded");
      assert.equal(persistent.attempt.state, "succeeded");
      assert.equal(persistent.guard.active, false);
    });

    await suite.test("resolves reconciliation case, order, attempt, and guard atomically", async () => {
      const initial = {
        order: {
          id: "order-1", siteId: "site-1", userId: "user-1", state: "unknown_outcome",
          version: 4, transitionSeq: 4,
        },
        attempt: {
          id: "attempt-1", orderId: "order-1", attemptNo: 1, state: "unknown_outcome",
        },
        case: {
          id: "case-1", orderId: "order-1", classification: "matched_success",
          state: "open", version: 1, transitionSeq: 1,
        },
        guard: {
          siteId: "site-1", userId: "user-1", orderId: "order-1", active: true, transitionSeq: 1,
        },
        decision: {
          id: "decision-1", caseId: "case-1", outcome: "succeeded", reasonCode: "matched_success",
        },
        conflictingOpenCase: null,
        orderTransitions: [],
        caseTransitions: [],
      };
      const makePrisma = (persistent, failAt, lockEvents) => ({
        async $transaction(callback) {
          const working = structuredClone(persistent);
          const tx = {
            $queryRaw: async (query) => {
              if (query.text.includes("oroplay_reconciliation_cases")) {
                lockEvents.push("case");
                return [working.case];
              }
              if (query.text.includes("oroplay_transfer_orders")) {
                lockEvents.push("order");
                return [working.order];
              }
              if (query.text.includes("oroplay_transfer_attempts")) {
                lockEvents.push("attempt");
                return [working.attempt];
              }
              if (query.text.includes("pg_advisory")) return [];
              if (query.text.includes("oroplay_user_transfer_guards")) return [working.guard];
              return [];
            },
            oroplayReconciliationCase: {
              findUnique: async () => ({ ...working.case, order: working.order, evidence: {} }),
              findFirst: async () => working.conflictingOpenCase,
              update: async ({ data }) => {
                working.case = {
                  ...working.case,
                  state: data.state,
                  classification: data.classification,
                  transitionSeq: data.transitionSeq,
                  version: working.case.version + 1,
                  resolutionDecisionId: data.resolutionDecisionId,
                };
                return working.case;
              },
            },
            oroplayReconciliationResolutionDecision: {
              findUnique: async () => working.decision,
            },
            oroplayTransferAttempt: {
              findFirst: async () => working.attempt,
              update: async ({ data }) => {
                if (failAt === "attempt") throw new Error("attempt update failed");
                working.attempt = { ...working.attempt, ...data };
                return working.attempt;
              },
            },
            oroplayReconciliationTransition: {
              create: async ({ data }) => (working.caseTransitions.push(data), data),
            },
            oroplayTransferOrder: {
              update: async ({ data }) => {
                working.order = {
                  ...working.order,
                  state: data.state,
                  version: working.order.version + 1,
                  transitionSeq: data.transitionSeq,
                };
                return working.order;
              },
            },
            oroplayTransferStateTransition: {
              create: async ({ data }) => {
                if (failAt === "transition") throw new Error("order transition failed");
                working.orderTransitions.push(data);
                return data;
              },
            },
            oroplayUserTransferGuard: {
              upsert: async () => working.guard,
              update: async ({ data }) => {
                working.guard = { ...working.guard, ...data };
                return working.guard;
              },
            },
          };
          const result = await callback(tx);
          Object.assign(persistent, working);
          return result;
        },
      });
      const resolve = async (persistent, failAt = null, lockEvents = []) => {
        const service = createOroplayReconciliationService(
          makePrisma(persistent, failAt, lockEvents),
          { fetch: async () => ({ status: "unavailable", reasonCode: "unused" }) },
          () => new Date("2026-07-19T10:00:00.000Z"),
          { sql }
        );
        await service.resolve({ caseId: "case-1", decisionId: "decision-1", actor: "reviewer-1" });
      };

      const successful = structuredClone(initial);
      const lockEvents = [];
      await resolve(successful, null, lockEvents);
      assert.deepEqual(lockEvents.slice(0, 3), ["order", "case", "attempt"]);
      assert.equal(successful.order.state, "succeeded");
      assert.equal(successful.attempt.state, "succeeded");
      assert.equal(successful.case.state, "resolved_success");
      assert.equal(successful.guard.active, false);
      assert.equal(successful.orderTransitions.length, 1);
      assert.equal(successful.caseTransitions.length, 1);

      for (const failAt of ["transition", "attempt"]) {
        const persistent = structuredClone(initial);
        await assert.rejects(resolve(persistent, failAt), new RegExp(`${failAt === "transition" ? "order transition" : "attempt update"} failed`));
        assert.deepEqual(persistent, initial);
      }

      const stale = structuredClone(initial);
      stale.conflictingOpenCase = { id: "case-2" };
      await assert.rejects(resolve(stale), /another open reconciliation case prevents guard clearing/);
      assert.deepEqual(stale, { ...initial, conflictingOpenCase: { id: "case-2" } });
    });

    await suite.test("rejects credential, URL, header, raw payload, and malformed evidence", () => {
      for (const input of [
        { kind: "provider_error", summary: "bearer abc" },
        { kind: "provider_error", providerReference: "https://provider.invalid" },
        { kind: "provider_error", authorizationHeader: "masked" },
        { kind: "provider_error", rawPayload: "masked" },
        { kind: "provider_error", requestHash: "not-a-hash" },
        { kind: "provider_error", summary: { nested: true } },
        { kind: "provider_error", summary: "client_secret=masked" },
        { kind: "provider_error", summary: "accepted\u0000ignored" },
        { kind: "provider_error", summary: "x".repeat(257) },
        Object.create({ kind: "provider_error" }),
      ]) {
        assert.throws(() => sanitizeEvidence(input));
      }
      const evidence = sanitizeEvidence({
        kind: "provider_response",
        httpStatus: 200,
        responseHash: "a".repeat(64),
        statusCode: "accepted",
      });
      assert(Object.isFrozen(evidence));
      assert.throws(() => sanitizeEvidence(Object.assign(Object.create(null), {
        kind: "provider_response",
      })), /plain object/);
    });

    await suite.test("covers immutable, append-only, tenant, guard, and reconciliation SQL constraints", () => {
      const schema = fs.readFileSync(path.join(__dirname, "../../prisma/schema.prisma"), "utf8");
      const migration = fs.readFileSync(
        path.join(__dirname, "../../prisma/migrations/20260719000000_oro4_transfer_persistence/migration.sql"),
        "utf8"
      );
      for (const marker of [
        "oro4_approval_immutable",
        "oro4_order_transition_append_only",
        "oro4_history_evidence_append_only",
        "oro4_approval_single_disposition",
        "oro4_order_projection_immutable",
        "oro4_attempt_projection_immutable",
        "oro4_order_projection_no_delete",
        "oro4_attempt_projection_no_delete",
        "oro4_reconciliation_projection_no_delete",
        "oro4_guard_projection_no_delete",
        "oro4_kill_switch_projection_no_delete",
        "oroplay_user_transfer_guards_order_fkey",
        "oroplay_transfer_state_transitions_attempt_fkey",
        "oroplay_transfer_orders_approval_fkey",
        "oroplay_transfer_orders_approvalUseId_fkey",
        "oroplay_approval_envelope_uses_binding_key",
        "oro4_approval_use_digest_ck",
        "DEFERRABLE INITIALLY DEFERRED",
        "oroplay_approval_envelope_revocations_envelope_fkey",
        "oroplay_reconciliation_cases_evidence_fkey",
        "oroplay_reconciliation_cases_resolutionDecision_fkey",
        "oro4_reconciliation_resolution_ck",
        "oro4_one_open_reconciliation_case_per_order",
        "oro4_kill_switch_scope_ck",
        "oro4_evidence_codes_ck",
        "oro4_evidence_sensitive_shape_ck",
        "oro4_one_active_claim_per_order",
        "oro4_claimable_order_idx",
        "oro4_attempt_lease_expiry_idx",
      ]) {
        assert(migration.includes(marker), `missing migration marker ${marker}`);
      }
      assert.match(
        migration,
        /WHERE "state" IN \('claimed','dispatch_started','unknown_outcome'\)/
      );
      const forwardUniqueMigration = fs.readFileSync(
        path.join(
          __dirname,
          "../../prisma/migrations/20260721000000_oroplay_forward_unique_bindings/migration.sql"
        ),
        "utf8"
      );
      for (const indexName of [
        "oroplay_transfer_orders_approval_binding_key",
        "oroplay_approval_envelope_uses_siteId_userId_envelopeId_envelopeDigest_key",
        "oroplay_approval_envelope_uses_siteId_userId_orderId_key",
        "oroplay_approval_envelope_revocations_siteId_userId_envelopeId_key",
        "oroplay_reconciliation_cases_evidence_binding_key",
        "oroplay_reconciliation_cases_resolution_binding_key",
      ]) {
        assert.match(migration, new RegExp(`CREATE UNIQUE INDEX "${indexName}"`));
        assert.match(
          forwardUniqueMigration,
          new RegExp(`CREATE UNIQUE INDEX IF NOT EXISTS "${indexName}"`)
        );
      }
      const providerIdentityMigration = fs.readFileSync(
        path.join(
          __dirname,
          "../../prisma/migrations/20260721010000_oroplay_attempt_provider_order_no_enforcement/migration.sql"
        ),
        "utf8"
      );
      for (const marker of [
        "'FM9999999999999990.00'",
        "cannot derive canonical OroPlay attempt identity from invalid legacy data",
        "canonical OroPlay attempt identity collision detected",
        "legacy OroPlay attempt identity differs from its canonical value",
        'AND a."providerOrderNo" IS NULL',
        'CREATE UNIQUE INDEX IF NOT EXISTS "oroplay_attempt_provider_order_no_key"',
        'ALTER COLUMN "providerOrderNo" SET NOT NULL',
      ]) {
        assert(
          providerIdentityMigration.includes(marker),
          `missing provider identity migration marker ${marker}`
        );
      }
      assert.match(
        providerIdentityMigration,
        /'oro4-v1'[\s\S]*?o\."amount"[\s\S]*?'\|attempt:' \|\| a\."attemptNo"::text/
      );
      const persistenceSource = fs.readFileSync(
        path.join(__dirname, "../services/oroplayPersistenceTransaction.js"),
        "utf8"
      );
      assert.match(
        persistenceSource,
        /FROM "oroplay_approval_envelopes" WHERE "digest" = \$\{digest\} FOR UPDATE/
      );
      const claimSource = fs.readFileSync(
        path.join(__dirname, "../services/oroplayTransferClaim.service.js"),
        "utf8"
      );
      assert.match(claimSource, /NOT EXISTS \(\s*SELECT 1\s*FROM "oroplay_user_transfer_guards"/);
      assert.match(claimSource, /COUNT\(\*\)::int[\s\S]*?< o\."maxPreDispatchAttempts"/);
      const reconciliationSource = fs.readFileSync(
        path.join(__dirname, "../services/oroplayReconciliation.service.js"),
        "utf8"
      );
      assert.match(reconciliationSource, /approved reconciliation decision is required/);
      assert.match(reconciliationSource, /contradicts authoritative evidence/);
      assert.match(reconciliationSource, /evidence is not conclusive; case and user guard must remain open/);
      assert.match(reconciliationSource, /an open reconciliation case appeared while the order was being locked/);
      assert.match(reconciliationSource, /another open reconciliation case prevents guard clearing/);
      assert.match(reconciliationSource, /state: "unknown_outcome"/);
      assert.match(reconciliationSource, /lockAttempt\(tx, sql, record\.orderId, attemptCandidate\.id\)/);
      assert.match(reconciliationSource, /data: \{ state: outcome, concludedAt: resolvedAt \}/);
      assert.match(reconciliationSource, /attemptId: attempt\.id/);
      assert.match(reconciliationSource, /attemptSequence: attempt\.attemptNo/);
      for (const [label, pattern] of [
        ["tenant uniqueness", /@@unique\(\[siteId,\s*id\]\)/],
        ["version uniqueness", /@@unique\(\[id,\s*version\]\)/],
        ["tenant approval digest", /@@unique\(\[siteId,\s*userId,\s*digest\]\)/],
        ["approval envelope identity binding", /@@unique\(\[siteId,\s*userId,\s*id,\s*digest\]\)/],
        ["approval use order and envelope binding", /@@unique\(\[siteId,\s*userId,\s*orderId,\s*id,\s*envelopeDigest\]\)/],
        ["bound approval use relation", /fields:\s*\[siteId,\s*userId,\s*id,\s*approvalUseId,\s*approvalDigest\],\s*references:\s*\[siteId,\s*userId,\s*orderId,\s*id,\s*envelopeDigest\]/],
        ["tenant reconciliation evidence", /@@unique\(\[siteId,\s*userId,\s*orderId,\s*id\]\)/],
        ["tenant attempt identity", /@@unique\(\[siteId,\s*userId,\s*orderId,\s*id\]\)/],
        ["provider order identity", /@@unique\(\[provider,\s*orderNo\]\)/],
        ["bound approval use", /approvalUseId\s+String\s+@unique/],
        ["composite resolution decision", /fields:\s*\[id,\s*resolutionDecisionId\],\s*references:\s*\[caseId,\s*id\]/],
        ["attempt transition sequence", /attemptSequence\s+Int\?/],
        ["approval revocation", /revocation\s+OroplayApprovalEnvelopeRevocation\?/],
      ]) {
        assert.match(schema, pattern, `missing schema marker ${label}`);
      }
    });

    await suite.test("keeps Gate-1 persistence disconnected from runtime and migration wiring", () => {
      const root = path.join(__dirname, "../..");
      const gate1Sources = [
        ...collectJavaScriptFiles(path.join(root, "src/game-provider-oroplay")),
        ...[
          "oroplayApprovalEnvelope.service.js",
          "oroplayExecutionEvidence.service.js",
          "oroplayKillSwitch.service.js",
          "oroplayPersistenceTransaction.js",
          "oroplayReconciliation.service.js",
          "oroplayTransferClaim.service.js",
          "oroplayTransferOrder.service.js",
        ].map((name) => path.join(root, "src/services", name)),
      ];
      const prohibitedRuntimePattern =
        /require\(["'](?:node:)?(?:http|https|net|tls|dns|dgram|axios|got|undici|node-fetch|@prisma\/client)["']\)|new\s+PrismaClient|DATABASE_URL|prisma\s+migrate|migrate\s+(?:dev|deploy)/i;
      for (const sourcePath of gate1Sources) {
        assert.doesNotMatch(
          fs.readFileSync(sourcePath, "utf8"),
          prohibitedRuntimePattern,
          `${path.relative(root, sourcePath)} must remain transport-, database-, and migration-disconnected`
        );
      }

      const wiringPattern =
        /oroplay(?:TransferOrder|TransferClaim|ApprovalEnvelope|Reconciliation|KillSwitch|ExecutionEvidence|PersistenceTransaction)/;
      for (const directory of ["app", "controllers", "routes", "queues", "schedulers", "wallet"]) {
        for (const sourcePath of collectJavaScriptFiles(path.join(root, "src", directory))) {
          assert.doesNotMatch(
            fs.readFileSync(sourcePath, "utf8"),
            wiringPattern,
            `${path.relative(root, sourcePath)} must not wire ORO-4 Gate-1 persistence`
          );
        }
      }
    });

    await suite.test("rehearses post-dispatch crash recovery without redispatch", async () => {
      const calls = [];
      let claimCalls = 0;
      const executor = {
        async reset() {
          calls.push("reset");
        },
        async execute(operation) {
          calls.push(operation);
          if (operation === "claim_next") {
            claimCalls += 1;
            return claimCalls === 1 ? { attemptId: "attempt-1" } : null;
          }
          return undefined;
        },
        async snapshot() {
          calls.push("snapshot");
          return {
            orderState: "unknown_outcome",
            states: ["approved", "claimed", "dispatch_started", "unknown_outcome"],
            activeGuards: 1,
            activeClaims: 1,
            providerTransportCalls: 1,
          };
        },
        async disconnect() {
          calls.push("disconnect");
        },
        async reconnect() {
          calls.push("reconnect");
        },
      };

      await CASE_RUNNERS["post-dispatch-crash"](executor, "post-dispatch-crash");

      assert.deepEqual(calls, [
        "reset",
        "seed_approved_order",
        "claim_next",
        "mark_dispatch_started",
        "disconnect",
        "reconnect",
        "advance_clock_past_lease",
        "recover_stale_dispatch_started",
        "claim_next",
        "snapshot",
      ]);
      assert.equal(claimCalls, 2);
    });

    await suite.test("prepares every guarded Gate-2 rehearsal without acquiring an executor", () => {
      assert.deepEqual(
        Object.keys(CASE_RUNNERS).sort(),
        ORO4_TRANSFER_PERSISTENCE_CASES.map((item) => item.id).sort()
      );
      assert.deepEqual(
        REQUIRED_EXECUTOR_METHODS,
        ["reset", "execute", "snapshot", "disconnect", "reconnect"]
      );
      const safeEnv = {
        DATABASE_URL: "postgresql://oro4_test@localhost/oro4_test",
        ORO4_DISPOSABLE_DB_TARGET: "confirmed",
      };
      assert.doesNotThrow(() => assertLocalDisposableTarget(safeEnv));
      assert.throws(
        () => assertLocalDisposableTarget({
          ...safeEnv,
          DATABASE_URL: "postgresql://oro4_test@db.example.invalid/oro4_test",
        }),
        /local disposable PostgreSQL/
      );
      assert.throws(
        () => assertLocalDisposableTarget({ ...safeEnv, ORO4_DISPOSABLE_DB_TARGET: "no" }),
        /ORO4_DISPOSABLE_DB_TARGET=confirmed/
      );
    });

    await suite.test("evaluates global, site, and operation controls in deterministic order", async () => {
      const seen = [];
      const tx = {
        $queryRaw: async (query) => {
          if (query.text.includes("kill_switches")) {
            const key = query.values[0];
            seen.push(key);
            return key === "global" ? [{ scopeKey: key, state: "open" }] : [];
          }
          return [];
        },
      };
      const result = await lockTransferControls(tx, sql, "site-1", "deposit");
      assert.equal(result.allowed, true);
      assert.deepEqual(seen, ["global", "site:site-1", "operation:site-1:deposit"]);
    });

    await suite.test("fails closed on missing, duplicate, malformed, or unreadable controls", async () => {
      const resultFor = (mode) => ({
        $queryRaw: async (query) => {
          if (!query.text.includes("kill_switches")) return [];
          const key = query.values[0];
          if (mode === "unreadable") return null;
          if (key !== "global") return [];
          if (mode === "missing") return [];
          if (mode === "duplicate") {
            return [{ scopeKey: "global", state: "open" }, { scopeKey: "global", state: "open" }];
          }
          if (mode === "malformed") return [{ scopeKey: "global", state: "unexpected" }];
          return [{ scopeKey: "global", state: "open" }];
        },
      });
      await assert.rejects(lockTransferControls(resultFor("missing"), sql, "site-1", "deposit"), /missing or malformed/);
      await assert.rejects(lockTransferControls(resultFor("duplicate"), sql, "site-1", "deposit"), /malformed or ambiguous/);
      await assert.rejects(lockTransferControls(resultFor("malformed"), sql, "site-1", "deposit"), /missing or malformed/);
      await assert.rejects(lockTransferControls(resultFor("unreadable"), sql, "site-1", "deposit"), /unreadable/);
    });

    await suite.test("requires transaction-bound kill-switch authorization", async () => {
      let unlockedReadAttempted = false;
      const service = createOroplayKillSwitchService({
        oroplayKillSwitch: {
          findMany: async () => {
            unlockedReadAttempted = true;
            throw new Error("unlocked read must not occur");
          },
        },
      }, { sql });
      await assert.rejects(
        service.assertTransferAllowed({ siteId: "site-1", operation: "deposit" }),
        /transaction context is required/
      );
      const seen = [];
      const tx = {
        $queryRaw: async (query) => {
          if (query.text.includes("kill_switches")) {
            const key = query.values[0];
            seen.push(key);
            return key === "global" ? [{ scopeKey: key, state: "open" }] : [];
          }
          return [];
        },
      };
      const authorization = await service.assertTransferAllowed({
        tx,
        siteId: "site-1",
        operation: "deposit",
      });
      assert.equal(authorization.allowed, true);
      assert.equal(unlockedReadAttempted, false);
      assert.deepEqual(seen, ["global", "site:site-1", "operation:site-1:deposit"]);
      assert.equal(GATE_2_VERIFICATION_STATUS.status, "pending_separate_approval");
      assert(GATE_2_VERIFICATION_STATUS.scope.includes("FOR UPDATE SKIP LOCKED concurrency"));
      assert(Object.values(OROPLAY_GATE1_PROOF_BOUNDARY).every((value) => value === false));
    });
  } finally {
    network.restore();
  }
  assert.deepEqual(network.calls, []);
});
