const { Prisma } = require("@prisma/client");

const MONEY_PATTERN = /^(0|[1-9]\d{0,15})(?:\.(\d{1,2}))?$/;
const MONEY_CURRENCY = "THB";

function amountError(message) {
  const error = new Error(message);
  error.statusCode = 400;
  error.code = "INVALID_MONEY_AMOUNT";
  return error;
}

function toDecimal(value) {
  if (value instanceof Prisma.Decimal) {
    const serialized = value.toString();
    if (!MONEY_PATTERN.test(serialized)) {
      throw amountError("Amount must use at most 2 decimal places");
    }
    return value;
  }
  if (value === null || value === undefined || value === "") {
    throw amountError("Amount is required");
  }

  if (typeof value === "number") {
    if (!Number.isSafeInteger(value)) {
      throw amountError("Amount must be supplied as an exact decimal string");
    }
    value = String(value);
  }
  if (typeof value !== "string" || !MONEY_PATTERN.test(value)) {
    throw amountError("Amount must be a canonical decimal with at most 2 decimal places");
  }

  return new Prisma.Decimal(value);
}

function assertPositiveAmount(value) {
  const amount = toDecimal(value);
  if (amount.lte(0)) {
    const error = new Error("Amount must be greater than 0");
    error.statusCode = 400;
    throw error;
  }
  return amount;
}

function assertMoneyCurrency(value = MONEY_CURRENCY) {
  if (value !== MONEY_CURRENCY) {
    const error = new Error(`Currency must be ${MONEY_CURRENCY}`);
    error.statusCode = 400;
    error.code = "UNSUPPORTED_MONEY_CURRENCY";
    throw error;
  }
  return MONEY_CURRENCY;
}

function formatMoney(value) {
  if (value === null || value === undefined) return null;
  return toDecimal(value).toFixed(2);
}

module.exports = {
  MONEY_CURRENCY,
  toDecimal,
  assertPositiveAmount,
  assertMoneyCurrency,
  formatMoney,
};
