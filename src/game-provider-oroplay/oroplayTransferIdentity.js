"use strict";

const crypto = require("crypto");
const {
  OROPLAY_TRANSFER_CURRENCY,
  OROPLAY_TRANSFER_OPERATIONS,
  OROPLAY_PROVIDER_ORDER_NO_PREFIX,
} = require("./oroplayTransferPersistence.constants");

const MAX_TRANSFER_AMOUNT = "9999999999999999.99";
const DECIMAL_PATTERN = /^(0|[1-9]\d{0,15})(?:\.(\d{1,2}))?$/;
const IDENTIFIER_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

class CanonicalDecimal {
  constructor(value) {
    this.value = value;
    Object.freeze(this);
  }

  toFixed(scale) {
    if (scale !== 2) throw new Error("ORO-4 transfer decimals support scale 2 only.");
    return this.value;
  }

  toString() {
    return this.value;
  }

  equals(other) {
    return this.value === normalizeTransferAmount(other).toFixed(2);
  }
}

function asInputString(value) {
  if (typeof value === "number") {
    throw new Error("transfer amount must not use Number; provide an exact decimal string or BigInt minor units.");
  }
  if (typeof value === "string" || typeof value === "bigint") {
    return String(value);
  }
  if (value && typeof value.toString === "function" && value.toString !== Object.prototype.toString) {
    return value.toString();
  }
  throw new Error("transfer amount must be a decimal-compatible value.");
}

function normalizeTransferAmount(value) {
  const input = asInputString(value);
  const match = DECIMAL_PATTERN.exec(input);
  if (!match) throw new Error("transfer amount must be a positive DECIMAL(18,2) value.");
  const fraction = (match[2] || "").padEnd(2, "0");
  const normalized = `${match[1]}.${fraction}`;
  if (normalized === "0.00") throw new Error("transfer amount must be positive.");
  const [whole] = normalized.split(".");
  const [maxWhole] = MAX_TRANSFER_AMOUNT.split(".");
  if (whole.length > maxWhole.length || (whole.length === maxWhole.length && normalized > MAX_TRANSFER_AMOUNT)) {
    throw new Error("transfer amount exceeds DECIMAL(18,2).");
  }
  return new CanonicalDecimal(normalized);
}

function minorUnitsToTransferAmount(minorUnits) {
  if (typeof minorUnits !== "bigint" || minorUnits <= 0n) {
    throw new Error("minor units must be a positive BigInt.");
  }
  const whole = minorUnits / 100n;
  const fraction = String(minorUnits % 100n).padStart(2, "0");
  return normalizeTransferAmount(`${whole}.${fraction}`);
}

function assertIdentifier(name, value) {
  if (!IDENTIFIER_PATTERN.test(String(value || ""))) {
    throw new Error(`${name} must be a non-empty safe identifier.`);
  }
  return String(value);
}

function assertCurrency(currency) {
  if (currency !== OROPLAY_TRANSFER_CURRENCY) throw new Error("ORO-4 transfer currency must be THB.");
  return currency;
}

function assertOperation(operation) {
  if (!OROPLAY_TRANSFER_OPERATIONS.includes(operation)) throw new Error("unsupported ORO-4 transfer operation.");
  return operation;
}

function assertIsoInstant(name, value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) throw new Error(`${name} must be a valid instant.`);
  return date.toISOString();
}

function normalizeAuthorizationLimits(limits) {
  if (!limits || !Number.isSafeInteger(limits.maxPreDispatchAttempts) ||
      limits.maxPreDispatchAttempts < 1 || limits.maxPreDispatchAttempts > 100) {
    throw new Error("authorizationLimits.maxPreDispatchAttempts must be an integer from 1 through 100.");
  }
  return Object.freeze({ maxPreDispatchAttempts: limits.maxPreDispatchAttempts });
}

function sha256(value) {
  return crypto.createHash("sha256").update(value, "utf8").digest("hex");
}

function buildApprovalEnvelopeDigest(input) {
  const amount = normalizeTransferAmount(input.amount).toFixed(2);
  const limits = normalizeAuthorizationLimits(input.authorizationLimits);
  const canonical = [
    "oro4-approval-v1",
    assertIdentifier("siteId", input.siteId),
    assertIdentifier("userId", input.userId),
    assertOperation(input.operation),
    assertIdentifier("businessReference", input.businessReference),
    amount,
    assertCurrency(input.currency),
    String(limits.maxPreDispatchAttempts),
    assertIsoInstant("issuedAt", input.issuedAt),
    assertIsoInstant("expiresAt", input.expiresAt),
  ].join("|");
  return sha256(canonical);
}

function canonicalizeTransferIntent(input) {
  const amount = normalizeTransferAmount(input.amount);
  const canonical = [
    "oro4-v1",
    assertIdentifier("siteId", input.siteId),
    assertIdentifier("userId", input.userId),
    assertOperation(input.operation),
    assertIdentifier("businessReference", input.businessReference),
    amount.toFixed(2),
    assertCurrency(input.currency),
    assertIdentifier("approvalDigest", input.approvalDigest),
  ].join("|");
  return Object.freeze({ canonical, amount, currency: OROPLAY_TRANSFER_CURRENCY });
}

function buildTransferIntentKey(input) {
  return sha256(canonicalizeTransferIntent(input).canonical);
}

function buildProviderOrderNo(input) {
  return `${OROPLAY_PROVIDER_ORDER_NO_PREFIX}${buildTransferIntentKey(input)}`;
}

function buildAttemptProviderOrderNo(input, attemptNo) {
  if (!Number.isSafeInteger(attemptNo) || attemptNo < 1 || attemptNo > 100) {
    throw new Error("attemptNo must be an integer from 1 through 100.");
  }
  const attemptKey = sha256(`${canonicalizeTransferIntent(input).canonical}|attempt:${attemptNo}`);
  return `${OROPLAY_PROVIDER_ORDER_NO_PREFIX}${attemptKey}`;
}

module.exports = {
  CanonicalDecimal,
  MAX_TRANSFER_AMOUNT,
  normalizeTransferAmount,
  minorUnitsToTransferAmount,
  normalizeAuthorizationLimits,
  buildApprovalEnvelopeDigest,
  canonicalizeTransferIntent,
  buildTransferIntentKey,
  buildProviderOrderNo,
  buildAttemptProviderOrderNo,
};
