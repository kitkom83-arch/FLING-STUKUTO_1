"use strict";

const OROPLAY_TRANSFER_OPERATIONS = Object.freeze(["deposit", "withdraw"]);
const OROPLAY_TRANSFER_CURRENCY = "THB";
const OROPLAY_TRANSFER_PROVIDER = "oroplay";
const OROPLAY_PROVIDER_ORDER_NO_PREFIX = "oro4_";
const OROPLAY_PROVIDER_ORDER_NO_LENGTH = 69;
const OROPLAY_PROVIDER_ORDER_NO_PATTERN = /^oro4_[a-f0-9]{64}$/;
const OROPLAY_CLAIM_CANDIDATE_SCAN_LIMIT = 25;
const OROPLAY_EXPIRED_PRE_DISPATCH_ATTEMPT_POLICY = "create_next_attempt";
const OROPLAY_GATE1_PROOF_BOUNDARY = Object.freeze({
  postgresConstraintsVerified: false,
  postgresTriggersVerified: false,
  postgresLocksVerified: false,
  skipLockedVerified: false,
  isolationVerified: false,
  reconnectVerified: false,
  crashDurabilityVerified: false,
  externalProviderExactlyOnceVerified: false,
});

const OROPLAY_ORDER_STATES = Object.freeze([
  "approved",
  "claimed",
  "dispatch_started",
  "unknown_outcome",
  "succeeded",
  "rejected",
  "cancelled",
]);

const OROPLAY_ATTEMPT_STATES = Object.freeze([
  "claimed",
  "dispatch_started",
  "unknown_outcome",
  "succeeded",
  "rejected",
  "released_pre_dispatch",
]);

const OROPLAY_ORDER_TRANSITIONS = Object.freeze({
  approved: Object.freeze(["claimed"]),
  claimed: Object.freeze(["approved", "dispatch_started"]),
  dispatch_started: Object.freeze(["unknown_outcome"]),
  unknown_outcome: Object.freeze(["succeeded", "rejected"]),
  succeeded: Object.freeze([]),
  rejected: Object.freeze([]),
  cancelled: Object.freeze([]),
});

const OROPLAY_RECONCILIATION_CLASSIFICATIONS = Object.freeze([
  "matched_success",
  "matched_rejected",
  "provider_only",
  "local_only",
  "amount_mismatch",
  "currency_mismatch",
  "duplicate_provider_order",
  "unknown_outcome",
  "authoritative_history_unavailable",
]);

const OROPLAY_RECONCILIATION_STATES = Object.freeze(["open", "resolved_success", "resolved_rejected"]);
const OROPLAY_RECONCILIATION_TRANSITIONS = Object.freeze({
  open: Object.freeze(["open", "resolved_success", "resolved_rejected"]),
  resolved_success: Object.freeze([]),
  resolved_rejected: Object.freeze([]),
});

const OROPLAY_EVIDENCE_KINDS = Object.freeze([
  "dispatch_boundary",
  "provider_response",
  "provider_error",
  "reconciliation",
  "authoritative_history",
]);

const OROPLAY_KILL_SWITCH_SCOPES = Object.freeze(["global", "site", "operation"]);
const OROPLAY_KILL_SWITCH_STATES = Object.freeze(["open", "blocked"]);

function isAllowedTransition(map, fromState, toState) {
  return Array.isArray(map[fromState]) && map[fromState].includes(toState);
}

module.exports = {
  OROPLAY_TRANSFER_OPERATIONS,
  OROPLAY_TRANSFER_CURRENCY,
  OROPLAY_TRANSFER_PROVIDER,
  OROPLAY_PROVIDER_ORDER_NO_PREFIX,
  OROPLAY_PROVIDER_ORDER_NO_LENGTH,
  OROPLAY_PROVIDER_ORDER_NO_PATTERN,
  OROPLAY_CLAIM_CANDIDATE_SCAN_LIMIT,
  OROPLAY_EXPIRED_PRE_DISPATCH_ATTEMPT_POLICY,
  OROPLAY_GATE1_PROOF_BOUNDARY,
  OROPLAY_ORDER_STATES,
  OROPLAY_ATTEMPT_STATES,
  OROPLAY_ORDER_TRANSITIONS,
  OROPLAY_RECONCILIATION_CLASSIFICATIONS,
  OROPLAY_RECONCILIATION_STATES,
  OROPLAY_RECONCILIATION_TRANSITIONS,
  OROPLAY_EVIDENCE_KINDS,
  OROPLAY_KILL_SWITCH_SCOPES,
  OROPLAY_KILL_SWITCH_STATES,
  isAllowedTransition,
};
