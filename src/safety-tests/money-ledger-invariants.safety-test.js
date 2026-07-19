const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { Prisma } = require("@prisma/client");
const {
  assertMoneyCurrency,
  toDecimal,
  formatMoney,
} = require("../utils/money");
const {
  normalizeIdempotencyKey,
  buildMoneyRequestHash,
  assertIdempotentReplay,
  assertTransition,
  assertTrustedCallbackEvidence,
  reconcileThreeWay,
} = require("../services/moneyLedgerInvariant.service");
const {
  sanitizeResult,
  processVerifiedFinancialCallback,
} = require("../services/financialCallbackReceipt.service");
const { normalizeDepositRequest } = require("../services/deposit.service");
const { normalizeWithdrawalRequest } = require("../services/withdraw.service");
const { createWalletMovement } = require("../services/wallet.service");

function expectCode(fn, code) {
  assert.throws(fn, (error) => error.code === code);
}

function createCallbackClient() {
  const receipts = new Map();
  let sequence = 0;
  const model = {
    async findUnique({ where }) {
      const key = where.siteId_providerCode_eventId;
      return receipts.get(`${key.siteId}:${key.providerCode}:${key.eventId}`) || null;
    },
    async create({ data }) {
      const key = `${data.siteId}:${data.providerCode}:${data.eventId}`;
      if (receipts.has(key)) {
        const error = new Error("duplicate");
        error.code = "P2002";
        error.meta = { target: ["siteId", "providerCode", "eventId"] };
        throw error;
      }
      const receipt = {
        id: `receipt-${++sequence}`,
        status: data.status || "processing",
        result: null,
        ...data,
      };
      receipts.set(key, receipt);
      return receipt;
    },
    async updateMany({ where, data }) {
      const receipt = [...receipts.values()].find((item) => item.id === where.id);
      if (!receipt || receipt.status !== where.status) return { count: 0 };
      Object.assign(receipt, data);
      return { count: 1 };
    },
  };
  return {
    financialCallbackReceipt: model,
    receipts,
    async $transaction(work) {
      return work({ financialCallbackReceipt: model });
    },
  };
}

function createAbortedCallbackClient(completedReceipt) {
  let transactionReadAfterAbort = false;
  let freshReadCount = 0;
  let aborted = false;
  const txModel = {
    async findUnique() {
      if (aborted) {
        transactionReadAfterAbort = true;
        const error = new Error("current transaction is aborted");
        error.code = "P2028";
        throw error;
      }
      return null;
    },
    async create() {
      aborted = true;
      const error = new Error("unique constraint");
      error.code = "P2002";
      error.meta = { target: ["siteId", "providerCode", "eventId"] };
      throw error;
    },
  };
  return {
    financialCallbackReceipt: {
      async findUnique() {
        freshReadCount += 1;
        return completedReceipt;
      },
    },
    async $transaction(work) {
      try {
        return await work({ financialCallbackReceipt: txModel });
      } catch (error) {
        aborted = false;
        throw error;
      }
    },
    get transactionReadAfterAbort() {
      return transactionReadAfterAbort;
    },
    get freshReadCount() {
      return freshReadCount;
    },
  };
}

async function run() {
  const memberPortalSource = fs.readFileSync(
    path.join(__dirname, "..", "member-portal-ui", "app.js"),
    "utf8"
  );
  const moneyDemoSource = fs.readFileSync(
    path.join(__dirname, "..", "money-demo-ui", "app.js"),
    "utf8"
  );
  const { createManager } = require("../shared-ui/logicalSubmissionIdempotency");
  const storageEntries = new Map();
  const storage = {
    getItem: (key) => storageEntries.get(key) || null,
    setItem: (key, value) => storageEntries.set(key, value),
    removeItem: (key) => storageEntries.delete(key),
  };
  let generatedKeys = 0;
  const submissionKeys = createManager({
    storage,
    scope: "safety-test",
    randomUUID: () => `uuid-${++generatedKeys}`,
  });
  const firstDepositKey = submissionKeys.acquire("deposit", { amount: "25", note: " memo " });
  assert.strictEqual(
    submissionKeys.acquire("deposit", { amount: "25.00", note: "memo" }).key,
    firstDepositKey.key,
    "normalized-equivalent retries must retain the logical submission key"
  );
  submissionKeys.failed("deposit", firstDepositKey.fingerprint, { status: 503 });
  assert.strictEqual(
    submissionKeys.acquire("deposit", { amount: "25.0", note: "memo" }).key,
    firstDepositKey.key,
    "ambiguous server failures must retain the logical submission key"
  );
  const changedDepositKey = submissionKeys.acquire("deposit", { amount: "25.01", note: "memo" });
  assert.notStrictEqual(changedDepositKey.key, firstDepositKey.key);
  submissionKeys.failed("deposit", changedDepositKey.fingerprint, { status: 422 });
  assert.notStrictEqual(
    submissionKeys.acquire("deposit", { amount: "25.01", note: "memo" }).key,
    changedDepositKey.key,
    "definitive client errors must retire the logical submission key"
  );
  const withdrawalKey = submissionKeys.acquire("withdrawal", { amount: "10", note: "" });
  submissionKeys.accepted("withdrawal", withdrawalKey.fingerprint);
  assert.notStrictEqual(
    submissionKeys.acquire("withdrawal", { amount: "10.00", note: null }).key,
    withdrawalKey.key,
    "accepted submissions must retire their logical submission key"
  );
  assert.match(memberPortalSource, /moneySubmissionIdempotency\.acquire/);
  assert.match(moneyDemoSource, /moneySubmissionIdempotency\.acquire/);
  assert.doesNotMatch(memberPortalSource, /"Idempotency-Key": `deposit-\$\{globalThis\.crypto\.randomUUID/);
  assert.doesNotMatch(memberPortalSource, /"Idempotency-Key": `withdrawal-\$\{globalThis\.crypto\.randomUUID/);
  assert.match(
    moneyDemoSource,
    /Object\.assign\(headers, config\.headers \|\| \{\}\)/,
    "money demo requests must forward caller headers"
  );
  assert.doesNotMatch(moneyDemoSource, /"Idempotency-Key": `deposit-\$\{globalThis\.crypto\.randomUUID/);
  assert.doesNotMatch(moneyDemoSource, /"Idempotency-Key": `withdrawal-\$\{globalThis\.crypto\.randomUUID/);

  assert.strictEqual(formatMoney("0"), "0.00");
  assert.strictEqual(formatMoney("9999999999999999.99"), "9999999999999999.99");
  assert.strictEqual(assertMoneyCurrency(), "THB");
  expectCode(() => assertMoneyCurrency("USD"), "UNSUPPORTED_MONEY_CURRENCY");
  assert.ok(toDecimal(25).equals(new Prisma.Decimal("25")));
  for (const value of ["1.001", "01.00", "1e2", "-1", "NaN", "", 0.1]) {
    expectCode(() => toDecimal(value), "INVALID_MONEY_AMOUNT");
  }

  assert.strictEqual(normalizeIdempotencyKey("money-request-001"), "money-request-001");
  expectCode(() => normalizeIdempotencyKey("short"), "IDEMPOTENCY_KEY_REQUIRED");
  const request = {
    siteId: "site-a",
    userId: "user-a",
    amount: "12.30",
    bankAccountId: "bank-a",
  };
  const hash = buildMoneyRequestHash(request);
  assert.strictEqual(hash, buildMoneyRequestHash({ bankAccountId: "bank-a", amount: "12.30", userId: "user-a", siteId: "site-a" }));
  expectCode(
    () => buildMoneyRequestHash({ ...request, currency: "USD" }),
    "UNSUPPORTED_MONEY_CURRENCY"
  );
  assert.doesNotThrow(() => assertIdempotentReplay(hash, hash));
  expectCode(() => assertIdempotentReplay(hash, buildMoneyRequestHash({ ...request, amount: "12.31" })), "IDEMPOTENCY_PAYLOAD_CONFLICT");

  const depositRequest = normalizeDepositRequest("user-a", "site-a", {
    amount: "25.00",
    idempotency_key: "deposit-fields-001",
    channel: "bank",
    slip_file_url: "  https://files.invalid/slip-1  ",
    note: "  member note  ",
  });
  const equivalentDepositRequest = normalizeDepositRequest("user-a", "site-a", {
    amount: "25",
    idempotency_key: "deposit-fields-001",
    channel: "bank",
    slipFileUrl: "https://files.invalid/slip-1",
    note: "member note",
  });
  assert.strictEqual(depositRequest.slipFileUrl, "https://files.invalid/slip-1");
  assert.strictEqual(depositRequest.note, "member note");
  assert.doesNotThrow(() =>
    assertIdempotentReplay(depositRequest.requestHash, equivalentDepositRequest.requestHash)
  );
  for (const changed of [
    { slip_file_url: "https://files.invalid/slip-2", note: "member note" },
    { slip_file_url: "https://files.invalid/slip-1", note: "different note" },
  ]) {
    const changedDepositRequest = normalizeDepositRequest("user-a", "site-a", {
      amount: "25.00",
      idempotency_key: "deposit-fields-001",
      channel: "bank",
      ...changed,
    });
    expectCode(
      () => assertIdempotentReplay(depositRequest.requestHash, changedDepositRequest.requestHash),
      "IDEMPOTENCY_PAYLOAD_CONFLICT"
    );
  }

  const withdrawalRequest = normalizeWithdrawalRequest("user-a", "site-a", {
    amount: "10.00",
    idempotency_key: "withdraw-fields-001",
    user_bank_account_id: "bank-a",
    note: "  requested by member  ",
  });
  const equivalentWithdrawalRequest = normalizeWithdrawalRequest("user-a", "site-a", {
    amount: "10",
    idempotency_key: "withdraw-fields-001",
    user_bank_account_id: "bank-a",
    note: "requested by member",
  });
  assert.strictEqual(withdrawalRequest.note, "requested by member");
  assert.doesNotThrow(() =>
    assertIdempotentReplay(
      withdrawalRequest.requestHash,
      equivalentWithdrawalRequest.requestHash
    )
  );
  const changedWithdrawalRequest = normalizeWithdrawalRequest("user-a", "site-a", {
    amount: "10.00",
    idempotency_key: "withdraw-fields-001",
    user_bank_account_id: "bank-a",
    note: "different note",
  });
  expectCode(
    () =>
      assertIdempotentReplay(
        withdrawalRequest.requestHash,
        changedWithdrawalRequest.requestHash
      ),
    "IDEMPOTENCY_PAYLOAD_CONFLICT"
  );

  assert.doesNotThrow(() => assertTransition("deposit", "pending", "approved"));
  assert.doesNotThrow(() => assertTransition("withdrawal", "approved", "paid"));
  expectCode(() => assertTransition("deposit", "approved", "pending"), "INVALID_MONEY_STATE_TRANSITION");
  expectCode(() => assertTransition("withdrawal", "rejected", "paid"), "INVALID_MONEY_STATE_TRANSITION");

  expectCode(() => assertTrustedCallbackEvidence(null), "CALLBACK_TRUST_REQUIRED");
  const rawEvidence = {
    trustVerified: true,
    providerCode: "approved-adapter",
    eventId: "event-1",
    payloadHash: "a".repeat(64),
  };
  const evidence = assertTrustedCallbackEvidence(rawEvidence);
  assert.ok(Object.isFrozen(evidence));
  assert.deepStrictEqual(sanitizeResult({ outcome: "applied", transactionId: "tx-1", token: "must-not-persist" }), {
    outcome: "applied",
    transactionId: "tx-1",
  });

  const reconciliation = reconcileThreeWay({
    source: {
      referenceId: "wd-1",
      userId: "user-a",
      amount: "12.30",
      expectedStatus: "approved",
      expectedLedgerType: "withdraw",
      expectedLedgerDirection: "debit",
    },
    transaction: {
      referenceId: "wd-1",
      userId: "user-a",
      amount: "12.30",
      status: "approved",
    },
    ledger: {
      referenceId: "wd-1",
      userId: "user-a",
      amount: "-12.30",
      currency: "THB",
      type: "withdraw",
    },
  });
  assert.strictEqual(reconciliation.matched, true);
  assert.strictEqual(reconcileThreeWay({
    source: {
      referenceId: "wd-1",
      userId: "user-a",
      amount: "12.30",
      expectedStatus: "approved",
      expectedLedgerType: "withdraw",
      expectedLedgerDirection: "debit",
    },
    transaction: { referenceId: "wd-1", userId: "user-a", amount: "12.30", status: "approved" },
    ledger: { referenceId: "wd-1", userId: "user-a", amount: "-12.31", currency: "THB", type: "withdraw" },
  }).matched, false);
  expectCode(() => reconcileThreeWay({
    source: {
      referenceId: "wd-1",
      userId: "user-a",
      amount: "12.30",
      currency: "USD",
      expectedStatus: "approved",
      expectedLedgerType: "withdraw",
      expectedLedgerDirection: "debit",
    },
    transaction: { referenceId: "wd-1", userId: "user-a", amount: "12.30", status: "approved" },
    ledger: { referenceId: "wd-1", userId: "user-a", amount: "-12.30", currency: "USD", type: "withdraw" },
  }), "UNSUPPORTED_MONEY_CURRENCY");

  const callbackClient = createCallbackClient();
  let executions = 0;
  const first = await processVerifiedFinancialCallback({
    siteId: "site-a",
    evidence: rawEvidence,
    execute: async () => {
      executions += 1;
      return { outcome: "applied", transactionId: "tx-1", secret: "discarded" };
    },
  }, callbackClient);
  assert.strictEqual(first.replayed, false);
  const completedReceipt = callbackClient.receipts.get("site-a:approved-adapter:event-1");
  assert.ok(completedReceipt.completedAt instanceof Date);
  assert.strictEqual(completedReceipt.processedAt, undefined);
  const replay = await processVerifiedFinancialCallback({
    siteId: "site-a",
    evidence: rawEvidence,
    execute: async () => {
      executions += 1;
      return { outcome: "unexpected" };
    },
  }, callbackClient);
  assert.strictEqual(replay.replayed, true);
  assert.strictEqual(executions, 1);
  callbackClient.receipts.set("site-a:approved-adapter:event-default", {
    id: "receipt-default",
    siteId: "site-a",
    providerCode: "approved-adapter",
    eventId: "event-default",
    payloadHash: "e".repeat(64),
    status: "processing",
    result: null,
  });
  await assert.rejects(
    () =>
      processVerifiedFinancialCallback(
        {
          siteId: "site-a",
          evidence: {
            trustVerified: true,
            providerCode: "approved-adapter",
            eventId: "event-default",
            payloadHash: "e".repeat(64),
          },
          execute: async () => ({ outcome: "unexpected" }),
        },
        callbackClient
      ),
    (error) => error.code === "CALLBACK_IN_PROGRESS"
  );
  await assert.rejects(
    () => processVerifiedFinancialCallback({
      siteId: "site-a",
      evidence: { ...rawEvidence, payloadHash: "b".repeat(64) },
      execute: async () => ({ outcome: "unexpected" }),
    }, callbackClient),
    (error) => error.code === "IDEMPOTENCY_PAYLOAD_CONFLICT"
  );

  const racedEvidence = {
    trustVerified: true,
    providerCode: "approved-adapter",
    eventId: "event-race",
    payloadHash: "c".repeat(64),
  };
  const racedReceipt = {
    payloadHash: racedEvidence.payloadHash,
    status: "completed",
    result: { outcome: "applied", transactionId: "tx-race" },
  };
  const abortedClient = createAbortedCallbackClient(racedReceipt);
  let racedExecutions = 0;
  const racedReplay = await processVerifiedFinancialCallback({
    siteId: "site-a",
    evidence: racedEvidence,
    execute: async () => {
      racedExecutions += 1;
      return racedReceipt.result;
    },
  }, abortedClient);
  assert.strictEqual(racedReplay.replayed, true);
  assert.strictEqual(racedExecutions, 0);
  assert.strictEqual(abortedClient.transactionReadAfterAbort, false);
  assert.strictEqual(abortedClient.freshReadCount, 1);

  await assert.rejects(
    () =>
      processVerifiedFinancialCallback(
        {
          siteId: "site-a",
          evidence: {
            trustVerified: true,
            providerCode: "approved-adapter",
            eventId: "event-non-callback-unique",
            payloadHash: "f".repeat(64),
          },
          execute: async () => {
            const error = new Error("non-callback unique violation");
            error.code = "P2002";
            error.meta = { target: ["requestHash"] };
            throw error;
          },
        },
        callbackClient
      ),
    (error) => error.code === "P2002" && error.meta?.target?.[0] === "requestHash"
  );

  const concurrentClient = createCallbackClient();
  const concurrentEvidence = {
    trustVerified: true,
    providerCode: "approved-adapter",
    eventId: "event-concurrent",
    payloadHash: "d".repeat(64),
  };
  let concurrentExecutions = 0;
  let releaseExecution;
  const executionGate = new Promise((resolve) => {
    releaseExecution = resolve;
  });
  const invokeConcurrent = () => processVerifiedFinancialCallback({
    siteId: "site-a",
    evidence: concurrentEvidence,
    execute: async () => {
      concurrentExecutions += 1;
      await executionGate;
      return { outcome: "applied", transactionId: "tx-concurrent" };
    },
  }, concurrentClient);
  const concurrentFirst = invokeConcurrent();
  const concurrentSecond = invokeConcurrent();
  const concurrentOutcomesPromise = Promise.allSettled([
    concurrentFirst,
    concurrentSecond,
  ]);
  await new Promise((resolve) => setImmediate(resolve));
  releaseExecution();
  const concurrentOutcomes = await concurrentOutcomesPromise;
  assert.strictEqual(concurrentExecutions, 1);
  assert.strictEqual(
    concurrentOutcomes.filter((outcome) => outcome.status === "fulfilled").length,
    1
  );
  const rejectedConcurrent = concurrentOutcomes.find(
    (outcome) => outcome.status === "rejected"
  );
  assert.strictEqual(rejectedConcurrent.reason.code, "CALLBACK_IN_PROGRESS");

  const wallet = {
    id: "wallet-a",
    userId: "user-a",
    siteId: "site-a",
    balance: new Prisma.Decimal("20.00"),
    currency: "THB",
  };
  const ledgerRows = [];
  const walletTx = {
    user: {
      findUnique: async () => ({ id: "user-a", siteId: "site-a" }),
    },
    walletAccount: {
      findUnique: async () => wallet,
      create: async () => wallet,
      updateMany: async ({ where, data }) => {
        if (!wallet.balance.equals(where.balance)) return { count: 0 };
        wallet.balance = data.balance;
        return { count: 1 };
      },
    },
    walletLedger: {
      findFirst: async ({ where }) => ledgerRows.find((row) =>
        row.siteId === where.siteId &&
        row.referenceType === where.referenceType &&
        row.referenceId === where.referenceId &&
        row.type === where.type
      ) || null,
      create: async ({ data }) => {
        const row = { id: `ledger-${ledgerRows.length + 1}`, ...data };
        ledgerRows.push(row);
        return row;
      },
    },
  };
  const movement = {
    tx: walletTx,
    userId: "user-a",
    siteId: "site-a",
    type: "withdraw",
    amount: "5.00",
    referenceType: "withdraw_reservation",
    referenceId: "withdrawal-a",
    createdByType: "user",
    createdById: "user-a",
  };
  const reserved = await createWalletMovement(movement);
  assert.strictEqual(reserved.wallet.balance.toFixed(2), "15.00");
  const reservationReplay = await createWalletMovement(movement);
  assert.strictEqual(reservationReplay.ledger.id, reserved.ledger.id);
  assert.strictEqual(wallet.balance.toFixed(2), "15.00");
  wallet.currency = "USD";
  await assert.rejects(
    () => createWalletMovement(movement),
    (error) => error.code === "UNSUPPORTED_MONEY_CURRENCY"
  );
  wallet.currency = "THB";
  await assert.rejects(
    () => createWalletMovement({ ...movement, amount: "6.00" }),
    (error) => error.code === "LEDGER_REFERENCE_CONFLICT"
  );
  await assert.rejects(
    () => createWalletMovement({
      ...movement,
      tx: {
        ...walletTx,
        walletAccount: {
          ...walletTx.walletAccount,
          findUnique: async () => ({ ...wallet, currency: "USD" }),
        },
      },
      referenceId: "withdrawal-c",
    }),
    (error) => error.code === "UNSUPPORTED_MONEY_CURRENCY"
  );

  const staleTx = {
    ...walletTx,
    walletAccount: {
      ...walletTx.walletAccount,
      updateMany: async () => ({ count: 0 }),
    },
    walletLedger: {
      ...walletTx.walletLedger,
      findFirst: async () => null,
    },
  };
  await assert.rejects(
    () => createWalletMovement({ ...movement, tx: staleTx, referenceId: "withdrawal-b" }),
    (error) => error.code === "WALLET_CONCURRENT_UPDATE"
  );

  console.log("money ledger invariants safety: PASS");
}

run().catch((error) => {
  console.error("money ledger invariants safety: FAIL", error);
  process.exit(1);
});
