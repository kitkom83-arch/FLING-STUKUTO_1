const crypto = require("crypto");
const {
  MONEY_CURRENCY,
  assertMoneyCurrency,
  formatMoney,
} = require("../utils/money");

const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9._:-]{8,128}$/;
const TRANSITIONS = Object.freeze({
  deposit: Object.freeze({
    pending: Object.freeze(["approved", "rejected"]),
    approved: Object.freeze([]),
    rejected: Object.freeze([]),
  }),
  withdrawal: Object.freeze({
    pending: Object.freeze(["approved", "rejected"]),
    approved: Object.freeze(["paid"]),
    paid: Object.freeze([]),
    rejected: Object.freeze([]),
  }),
});

function invariantError(message, code, statusCode = 400) {
  const error = new Error(message);
  error.code = code;
  error.statusCode = statusCode;
  return error;
}

function normalizeIdempotencyKey(value) {
  if (typeof value !== "string" || !IDEMPOTENCY_KEY_PATTERN.test(value)) {
    throw invariantError(
      "A valid Idempotency-Key header is required",
      "IDEMPOTENCY_KEY_REQUIRED"
    );
  }
  return value;
}

function normalizeOptionalPersistedText(value, fieldName) {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") {
    throw invariantError(`${fieldName} must be a string`, "MONEY_REQUEST_FIELD_INVALID");
  }
  const normalized = value.trim();
  return normalized || null;
}

function stableStringify(value) {
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(",")}]`;
  }
  if (value && typeof value === "object") {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

function hashRequest(value) {
  return crypto.createHash("sha256").update(stableStringify(value)).digest("hex");
}

function assertIdempotentReplay(existingHash, requestedHash) {
  if (existingHash !== requestedHash) {
    throw invariantError(
      "Idempotency key was already used with a different request",
      "IDEMPOTENCY_PAYLOAD_CONFLICT",
      409
    );
  }
}

function assertTransition(kind, from, to) {
  const allowed = TRANSITIONS[kind] && TRANSITIONS[kind][from];
  if (!allowed || !allowed.includes(to)) {
    throw invariantError(
      `Invalid ${kind} transition from ${from} to ${to}`,
      "INVALID_MONEY_STATE_TRANSITION",
      409
    );
  }
}

function buildMoneyRequestHash({
  siteId,
  userId,
  amount,
  currency = MONEY_CURRENCY,
  ...rest
}) {
  return hashRequest({
    siteId,
    userId,
    amount: formatMoney(amount),
    currency: assertMoneyCurrency(currency),
    ...rest,
  });
}

function assertTrustedCallbackEvidence(evidence) {
  if (!evidence || evidence.trustVerified !== true) {
    throw invariantError(
      "Callback authentication is not configured or could not be verified",
      "CALLBACK_TRUST_REQUIRED",
      503
    );
  }
  if (
    typeof evidence.providerCode !== "string" ||
    !evidence.providerCode ||
    typeof evidence.eventId !== "string" ||
    !evidence.eventId ||
    !/^[a-f0-9]{64}$/.test(evidence.payloadHash || "")
  ) {
    throw invariantError("Callback evidence is incomplete", "CALLBACK_EVIDENCE_INVALID");
  }
  return Object.freeze({
    providerCode: evidence.providerCode,
    eventId: evidence.eventId,
    payloadHash: evidence.payloadHash,
  });
}

function reconcileThreeWay({ source, transaction, ledger }) {
  const currency = assertMoneyCurrency(source.currency);
  assertMoneyCurrency(ledger.currency);
  const amount = formatMoney(source.amount);
  const expectedLedgerAmount =
    source.expectedLedgerDirection === "debit" ? `-${amount}` : amount;
  const expected = {
    referenceId: String(source.referenceId),
    userId: String(source.userId),
    amount,
    ledgerAmount: expectedLedgerAmount,
    currency,
  };
  const mismatches = [];
  for (const field of ["referenceId", "userId", "amount"]) {
    if (String(transaction[field]) !== expected[field]) mismatches.push(`transaction.${field}`);
  }
  for (const field of ["referenceId", "userId", "currency"]) {
    if (String(ledger[field]) !== expected[field]) mismatches.push(`ledger.${field}`);
  }
  if (String(ledger.amount) !== expected.ledgerAmount) mismatches.push("ledger.amount");
  if (transaction.status !== source.expectedStatus) mismatches.push("transaction.status");
  if (ledger.type !== source.expectedLedgerType) mismatches.push("ledger.type");

  return Object.freeze({
    matched: mismatches.length === 0,
    mismatches: Object.freeze(mismatches),
    expected: Object.freeze(expected),
  });
}

module.exports = {
  TRANSITIONS,
  normalizeIdempotencyKey,
  normalizeOptionalPersistedText,
  hashRequest,
  assertIdempotentReplay,
  assertTransition,
  buildMoneyRequestHash,
  assertTrustedCallbackEvidence,
  reconcileThreeWay,
};
