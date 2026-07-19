"use strict";

const { normalizeTransferAmount } = require("./oroplayTransferIdentity");
const HISTORY_STATUS = Object.freeze(["available", "unavailable"]);
const MOVEMENT_OUTCOME = Object.freeze(["succeeded", "rejected", "unknown"]);
const SAFE_REFERENCE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const SHA256 = /^[a-f0-9]{64}$/;
const CURRENCY = /^[A-Z]{3}$/;

function validateAuthoritativeHistoryResult(input) {
  if (!input || !HISTORY_STATUS.includes(input.status)) throw new Error("authoritative history status is invalid.");
  if (input.status === "unavailable") {
    if (input.reasonCode !== "authoritative_history_unavailable") {
      throw new Error("unavailable authoritative history requires the fail-closed reason code.");
    }
    return Object.freeze({
      status: "unavailable",
      reasonCode: "authoritative_history_unavailable",
      records: Object.freeze([]),
    });
  }
  if (!Array.isArray(input.records) || input.records.length > 100) {
    throw new Error("authoritative history records must be a bounded array.");
  }
  const records = input.records.map((record) => {
    if (!record || !SAFE_REFERENCE.test(String(record.providerOrderNo || ""))) {
      throw new Error("authoritative history providerOrderNo is invalid.");
    }
    if (!MOVEMENT_OUTCOME.includes(record.outcome)) throw new Error("authoritative history outcome is invalid.");
    if (!SHA256.test(String(record.evidenceHash || ""))) throw new Error("authoritative history evidenceHash is invalid.");
    const amount = normalizeTransferAmount(record.amount).toFixed(2);
    if (!CURRENCY.test(String(record.currency || ""))) throw new Error("authoritative history currency is invalid.");
    return Object.freeze({
      providerOrderNo: String(record.providerOrderNo),
      outcome: record.outcome,
      amount,
      currency: String(record.currency),
      evidenceHash: record.evidenceHash,
    });
  });
  return Object.freeze({ status: "available", records: Object.freeze(records) });
}

function createUnavailableAuthoritativeHistoryPort() {
  return Object.freeze({
    async fetch() {
      return validateAuthoritativeHistoryResult({
        status: "unavailable",
        reasonCode: "authoritative_history_unavailable",
      });
    },
  });
}

module.exports = {
  validateAuthoritativeHistoryResult,
  createUnavailableAuthoritativeHistoryPort,
};
