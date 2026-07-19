-- ORO-4 Gate 1 review artifact only. Do not apply without independent review.

CREATE TABLE "oroplay_approval_envelopes" (
  "id" TEXT NOT NULL,
  "siteId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "operation" TEXT NOT NULL,
  "businessReference" TEXT NOT NULL,
  "amount" DECIMAL(18,2) NOT NULL,
  "currency" TEXT NOT NULL,
  "maxPreDispatchAttempts" INTEGER NOT NULL,
  "digest" TEXT NOT NULL,
  "approvedBy" TEXT NOT NULL,
  "issuedAt" TIMESTAMP(3) NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "oroplay_approval_envelopes_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "oro4_approval_operation_ck" CHECK ("operation" IN ('deposit', 'withdraw')),
  CONSTRAINT "oro4_approval_amount_ck" CHECK ("amount" > 0),
  CONSTRAINT "oro4_approval_currency_ck" CHECK ("currency" = 'THB'),
  CONSTRAINT "oro4_approval_attempt_limit_ck" CHECK ("maxPreDispatchAttempts" BETWEEN 1 AND 100),
  CONSTRAINT "oro4_approval_window_ck" CHECK ("issuedAt" < "expiresAt"),
  CONSTRAINT "oro4_approval_digest_ck" CHECK ("digest" ~ '^[a-f0-9]{64}$')
);

CREATE UNIQUE INDEX "oroplay_approval_envelopes_digest_key" ON "oroplay_approval_envelopes"("digest");
CREATE UNIQUE INDEX "oroplay_approval_envelopes_siteId_userId_id_key" ON "oroplay_approval_envelopes"("siteId", "userId", "id");
CREATE UNIQUE INDEX "oroplay_approval_envelopes_siteId_userId_id_digest_key" ON "oroplay_approval_envelopes"("siteId", "userId", "id", "digest");
CREATE UNIQUE INDEX "oroplay_approval_envelopes_siteId_userId_digest_key" ON "oroplay_approval_envelopes"("siteId", "userId", "digest");
CREATE INDEX "oroplay_approval_envelopes_siteId_userId_idx" ON "oroplay_approval_envelopes"("siteId", "userId");

CREATE TABLE "oroplay_transfer_orders" (
  "id" TEXT NOT NULL,
  "siteId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "intentKey" TEXT NOT NULL,
  "provider" TEXT NOT NULL,
  "orderNo" TEXT NOT NULL,
  "operation" TEXT NOT NULL,
  "businessReference" TEXT NOT NULL,
  "amount" DECIMAL(18,2) NOT NULL,
  "currency" TEXT NOT NULL,
  "approvalDigest" TEXT NOT NULL,
  "approvalUseId" TEXT NOT NULL,
  "maxPreDispatchAttempts" INTEGER NOT NULL,
  "state" TEXT NOT NULL,
  "transitionSeq" INTEGER NOT NULL DEFAULT 0,
  "version" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "oroplay_transfer_orders_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "oro4_order_provider_ck" CHECK ("provider" = 'oroplay'),
  CONSTRAINT "oro4_order_operation_ck" CHECK ("operation" IN ('deposit', 'withdraw')),
  CONSTRAINT "oro4_order_amount_ck" CHECK ("amount" > 0),
  CONSTRAINT "oro4_order_currency_ck" CHECK ("currency" = 'THB'),
  CONSTRAINT "oro4_order_state_ck" CHECK ("state" IN ('approved','claimed','dispatch_started','unknown_outcome','succeeded','rejected','cancelled')),
  CONSTRAINT "oro4_order_sequence_ck" CHECK ("transitionSeq" >= 1 AND "version" >= 1 AND "transitionSeq" = "version"),
  CONSTRAINT "oro4_order_attempt_limit_ck" CHECK ("maxPreDispatchAttempts" BETWEEN 1 AND 100),
  CONSTRAINT "oro4_order_intent_key_ck" CHECK ("intentKey" ~ '^[a-f0-9]{64}$')
);

CREATE UNIQUE INDEX "oroplay_transfer_orders_intentKey_key" ON "oroplay_transfer_orders"("intentKey");
CREATE UNIQUE INDEX "oroplay_transfer_orders_provider_orderNo_key" ON "oroplay_transfer_orders"("provider", "orderNo");
CREATE UNIQUE INDEX "oroplay_transfer_orders_approvalUseId_key" ON "oroplay_transfer_orders"("approvalUseId");
CREATE UNIQUE INDEX "oroplay_transfer_orders_siteId_userId_id_key" ON "oroplay_transfer_orders"("siteId", "userId", "id");
CREATE UNIQUE INDEX "oroplay_transfer_orders_approval_binding_key" ON "oroplay_transfer_orders"("siteId", "userId", "id", "approvalUseId", "approvalDigest");
CREATE UNIQUE INDEX "oroplay_transfer_orders_id_version_key" ON "oroplay_transfer_orders"("id", "version");
CREATE INDEX "oroplay_transfer_orders_siteId_userId_state_idx" ON "oroplay_transfer_orders"("siteId", "userId", "state");
CREATE INDEX "oroplay_transfer_orders_state_createdAt_id_idx" ON "oroplay_transfer_orders"("state", "createdAt", "id");
CREATE INDEX "oro4_claimable_order_idx" ON "oroplay_transfer_orders"("createdAt", "id", "siteId", "userId", "operation") WHERE "state" = 'approved';

CREATE TABLE "oroplay_approval_envelope_uses" (
  "id" TEXT NOT NULL,
  "siteId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "envelopeId" TEXT NOT NULL,
  "envelopeDigest" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "usedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "oroplay_approval_envelope_uses_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "oro4_approval_use_digest_ck" CHECK ("envelopeDigest" ~ '^[a-f0-9]{64}$')
);

CREATE UNIQUE INDEX "oroplay_approval_envelope_uses_envelopeId_key" ON "oroplay_approval_envelope_uses"("envelopeId");
CREATE UNIQUE INDEX "oroplay_approval_envelope_uses_orderId_key" ON "oroplay_approval_envelope_uses"("orderId");
CREATE UNIQUE INDEX "oroplay_approval_envelope_uses_siteId_userId_envelopeId_envelopeDigest_key" ON "oroplay_approval_envelope_uses"("siteId", "userId", "envelopeId", "envelopeDigest");
CREATE UNIQUE INDEX "oroplay_approval_envelope_uses_siteId_userId_orderId_key" ON "oroplay_approval_envelope_uses"("siteId", "userId", "orderId");
CREATE UNIQUE INDEX "oroplay_approval_envelope_uses_binding_key" ON "oroplay_approval_envelope_uses"("siteId", "userId", "orderId", "id", "envelopeDigest");

CREATE TABLE "oroplay_approval_envelope_revocations" (
  "id" TEXT NOT NULL,
  "siteId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "envelopeId" TEXT NOT NULL,
  "revokedBy" TEXT NOT NULL,
  "reasonCode" TEXT NOT NULL,
  "revokedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "oroplay_approval_envelope_revocations_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "oroplay_approval_envelope_revocations_envelopeId_key" ON "oroplay_approval_envelope_revocations"("envelopeId");
CREATE UNIQUE INDEX "oroplay_approval_envelope_revocations_siteId_userId_envelopeId_key" ON "oroplay_approval_envelope_revocations"("siteId", "userId", "envelopeId");

CREATE TABLE "oroplay_transfer_attempts" (
  "id" TEXT NOT NULL,
  "siteId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "attemptNo" INTEGER NOT NULL,
  "state" TEXT NOT NULL,
  "claimToken" TEXT NOT NULL,
  "claimedBy" TEXT NOT NULL,
  "leaseExpiresAt" TIMESTAMP(3) NOT NULL,
  "dispatchStartedAt" TIMESTAMP(3),
  "unknownOutcomeAt" TIMESTAMP(3),
  "concludedAt" TIMESTAMP(3),
  "releasedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "oroplay_transfer_attempts_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "oro4_attempt_number_ck" CHECK ("attemptNo" > 0),
  CONSTRAINT "oro4_attempt_state_ck" CHECK ("state" IN ('claimed','dispatch_started','unknown_outcome','succeeded','rejected','released_pre_dispatch')),
  CONSTRAINT "oro4_attempt_timestamps_ck" CHECK (
    ("state" <> 'dispatch_started' OR "dispatchStartedAt" IS NOT NULL) AND
    ("state" <> 'unknown_outcome' OR ("dispatchStartedAt" IS NOT NULL AND "unknownOutcomeAt" IS NOT NULL)) AND
    ("state" NOT IN ('succeeded','rejected') OR "concludedAt" IS NOT NULL) AND
    ("state" <> 'released_pre_dispatch' OR ("releasedAt" IS NOT NULL AND "dispatchStartedAt" IS NULL))
  )
);

CREATE UNIQUE INDEX "oroplay_transfer_attempts_claimToken_key" ON "oroplay_transfer_attempts"("claimToken");
CREATE UNIQUE INDEX "oroplay_transfer_attempts_siteId_userId_orderId_id_key" ON "oroplay_transfer_attempts"("siteId", "userId", "orderId", "id");
CREATE UNIQUE INDEX "oroplay_transfer_attempts_orderId_attemptNo_key" ON "oroplay_transfer_attempts"("orderId", "attemptNo");
CREATE UNIQUE INDEX "oro4_one_active_claim_per_order"
  ON "oroplay_transfer_attempts"("orderId")
  WHERE "state" IN ('claimed','dispatch_started','unknown_outcome');
CREATE INDEX "oroplay_transfer_attempts_orderId_state_idx" ON "oroplay_transfer_attempts"("orderId", "state");
CREATE INDEX "oro4_attempt_lease_expiry_idx" ON "oroplay_transfer_attempts"("leaseExpiresAt", "orderId") WHERE "state" = 'claimed';

CREATE TABLE "oroplay_transfer_state_transitions" (
  "id" TEXT NOT NULL,
  "siteId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "attemptId" TEXT,
  "attemptSequence" INTEGER,
  "sequence" INTEGER NOT NULL,
  "fromState" TEXT,
  "toState" TEXT NOT NULL,
  "reasonCode" TEXT NOT NULL,
  "actor" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "oroplay_transfer_state_transitions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "oro4_transition_sequence_ck" CHECK ("sequence" > 0),
  CONSTRAINT "oro4_transition_attempt_ck" CHECK (("attemptId" IS NULL) = ("attemptSequence" IS NULL)),
  CONSTRAINT "oro4_transition_state_ck" CHECK (
    ("fromState" IS NULL AND "toState" = 'approved' AND "sequence" = 1) OR
    ("fromState" = 'approved' AND "toState" = 'claimed') OR
    ("fromState" = 'claimed' AND "toState" IN ('approved','dispatch_started')) OR
    ("fromState" = 'dispatch_started' AND "toState" = 'unknown_outcome') OR
    ("fromState" = 'unknown_outcome' AND "toState" IN ('succeeded','rejected'))
  )
);

CREATE UNIQUE INDEX "oroplay_transfer_state_transitions_orderId_sequence_key" ON "oroplay_transfer_state_transitions"("orderId", "sequence");
CREATE INDEX "oroplay_transfer_state_transitions_attemptId_idx" ON "oroplay_transfer_state_transitions"("attemptId");

CREATE TABLE "oroplay_execution_evidence" (
  "id" TEXT NOT NULL,
  "siteId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "attemptId" TEXT,
  "sequence" INTEGER NOT NULL,
  "kind" TEXT NOT NULL,
  "statusCode" TEXT,
  "httpStatus" INTEGER,
  "providerReference" TEXT,
  "requestHash" TEXT,
  "responseHash" TEXT,
  "errorClass" TEXT,
  "summary" TEXT,
  "classification" TEXT,
  "sourceCode" TEXT,
  "correlationHash" TEXT,
  "duplicateCount" INTEGER,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "oroplay_execution_evidence_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "oro4_evidence_sequence_ck" CHECK ("sequence" > 0),
  CONSTRAINT "oro4_evidence_kind_ck" CHECK ("kind" IN ('dispatch_boundary','provider_response','provider_error','reconciliation','authoritative_history')),
  CONSTRAINT "oro4_evidence_http_ck" CHECK ("httpStatus" IS NULL OR "httpStatus" BETWEEN 100 AND 599),
  CONSTRAINT "oro4_evidence_duplicate_ck" CHECK ("duplicateCount" IS NULL OR "duplicateCount" BETWEEN 0 AND 100),
  CONSTRAINT "oro4_evidence_summary_ck" CHECK ("summary" IS NULL OR (char_length("summary") BETWEEN 1 AND 256 AND "summary" !~ E'[\\r\\n]')),
  CONSTRAINT "oro4_evidence_codes_ck" CHECK (
    ("statusCode" IS NULL OR "statusCode" ~ '^[A-Za-z][A-Za-z0-9_.:-]{0,63}$') AND
    ("providerReference" IS NULL OR "providerReference" ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$') AND
    ("errorClass" IS NULL OR "errorClass" ~ '^[A-Za-z][A-Za-z0-9_.:-]{0,63}$') AND
    ("classification" IS NULL OR "classification" ~ '^[A-Za-z][A-Za-z0-9_.:-]{0,63}$') AND
    ("sourceCode" IS NULL OR "sourceCode" ~ '^[A-Za-z][A-Za-z0-9_.:-]{0,63}$')
  ),
  CONSTRAINT "oro4_evidence_sensitive_shape_ck" CHECK (
    lower(concat_ws(
      ' ',
      "statusCode",
      "providerReference",
      "errorClass",
      "summary",
      "classification",
      "sourceCode"
    )) !~ '(authorization|bearer[[:space:]]|credential|password|secret|token|header|https?://|cookie|set-cookie|raw[_ -]?payload|api[_-]?key|private[_-]?key|access[_-]?key|client[_-]?secret|session[_-]?id)' AND
    coalesce("summary", '') !~ '[[:cntrl:]]'
  ),
  CONSTRAINT "oro4_evidence_hashes_ck" CHECK (
    ("requestHash" IS NULL OR "requestHash" ~ '^[a-f0-9]{64}$') AND
    ("responseHash" IS NULL OR "responseHash" ~ '^[a-f0-9]{64}$') AND
    ("correlationHash" IS NULL OR "correlationHash" ~ '^[a-f0-9]{64}$')
  )
);

CREATE UNIQUE INDEX "oroplay_execution_evidence_orderId_sequence_key" ON "oroplay_execution_evidence"("orderId", "sequence");
CREATE INDEX "oroplay_execution_evidence_attemptId_idx" ON "oroplay_execution_evidence"("attemptId");

CREATE TABLE "oroplay_authoritative_history_evidence" (
  "id" TEXT NOT NULL,
  "siteId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "reasonCode" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "oroplay_authoritative_history_evidence_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "oro4_history_status_ck" CHECK (
    ("status" = 'available' AND "reasonCode" IS NULL) OR
    ("status" = 'unavailable' AND "reasonCode" = 'authoritative_history_unavailable')
  )
);

CREATE INDEX "oroplay_authoritative_history_evidence_orderId_createdAt_idx" ON "oroplay_authoritative_history_evidence"("orderId", "createdAt");
CREATE UNIQUE INDEX "oroplay_authoritative_history_evidence_siteId_userId_orderId_id_key" ON "oroplay_authoritative_history_evidence"("siteId", "userId", "orderId", "id");

CREATE TABLE "oroplay_authoritative_history_records" (
  "id" TEXT NOT NULL,
  "siteId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "evidenceId" TEXT NOT NULL,
  "sequence" INTEGER NOT NULL,
  "providerOrderNo" TEXT NOT NULL,
  "outcome" TEXT NOT NULL,
  "amount" DECIMAL(18,2) NOT NULL,
  "currency" TEXT NOT NULL,
  "evidenceHash" TEXT NOT NULL,
  CONSTRAINT "oroplay_authoritative_history_records_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "oro4_history_record_sequence_ck" CHECK ("sequence" > 0),
  CONSTRAINT "oro4_history_record_outcome_ck" CHECK ("outcome" IN ('succeeded','rejected','unknown')),
  CONSTRAINT "oro4_history_record_amount_ck" CHECK ("amount" > 0),
  CONSTRAINT "oro4_history_record_currency_ck" CHECK ("currency" ~ '^[A-Z]{3}$'),
  CONSTRAINT "oro4_history_record_hash_ck" CHECK ("evidenceHash" ~ '^[a-f0-9]{64}$')
);

CREATE UNIQUE INDEX "oroplay_authoritative_history_records_evidenceId_sequence_key" ON "oroplay_authoritative_history_records"("evidenceId", "sequence");

CREATE TABLE "oroplay_reconciliation_cases" (
  "id" TEXT NOT NULL,
  "siteId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "evidenceId" TEXT NOT NULL,
  "classification" TEXT NOT NULL,
  "state" TEXT NOT NULL,
  "transitionSeq" INTEGER NOT NULL DEFAULT 0,
  "version" INTEGER NOT NULL DEFAULT 0,
  "retryAllowed" BOOLEAN NOT NULL DEFAULT false,
  "compensationAllowed" BOOLEAN NOT NULL DEFAULT false,
  "resolutionDecisionId" TEXT,
  "openedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "resolvedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "oroplay_reconciliation_cases_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "oro4_reconciliation_classification_ck" CHECK ("classification" IN ('matched_success','matched_rejected','provider_only','local_only','amount_mismatch','currency_mismatch','duplicate_provider_order','unknown_outcome','authoritative_history_unavailable')),
  CONSTRAINT "oro4_reconciliation_state_ck" CHECK ("state" IN ('open','resolved_success','resolved_rejected')),
  CONSTRAINT "oro4_reconciliation_resolution_ck" CHECK (
    ("state" = 'open' AND "resolvedAt" IS NULL) OR
    ("state" = 'resolved_success' AND "classification" = 'matched_success' AND "resolvedAt" IS NOT NULL) OR
    ("state" = 'resolved_rejected' AND "classification" = 'matched_rejected' AND "resolvedAt" IS NOT NULL)
  ),
  CONSTRAINT "oro4_reconciliation_retry_ck" CHECK ("retryAllowed" = false AND "compensationAllowed" = false),
  CONSTRAINT "oro4_reconciliation_version_ck" CHECK ("transitionSeq" >= 1 AND "version" >= 1 AND "transitionSeq" = "version")
);

CREATE UNIQUE INDEX "oroplay_reconciliation_cases_evidenceId_key" ON "oroplay_reconciliation_cases"("evidenceId");
CREATE UNIQUE INDEX "oroplay_reconciliation_cases_resolutionDecisionId_key" ON "oroplay_reconciliation_cases"("resolutionDecisionId");
CREATE UNIQUE INDEX "oroplay_reconciliation_cases_evidence_binding_key" ON "oroplay_reconciliation_cases"("siteId", "userId", "orderId", "evidenceId");
CREATE UNIQUE INDEX "oroplay_reconciliation_cases_resolution_binding_key" ON "oroplay_reconciliation_cases"("id", "resolutionDecisionId");
CREATE UNIQUE INDEX "oroplay_reconciliation_cases_id_version_key" ON "oroplay_reconciliation_cases"("id", "version");
CREATE UNIQUE INDEX "oroplay_reconciliation_cases_siteId_userId_orderId_id_key" ON "oroplay_reconciliation_cases"("siteId", "userId", "orderId", "id");
CREATE INDEX "oroplay_reconciliation_cases_orderId_state_idx" ON "oroplay_reconciliation_cases"("orderId", "state");
CREATE UNIQUE INDEX "oro4_one_open_reconciliation_case_per_order" ON "oroplay_reconciliation_cases"("orderId") WHERE "state" = 'open';

CREATE TABLE "oroplay_reconciliation_transitions" (
  "id" TEXT NOT NULL,
  "siteId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "caseId" TEXT NOT NULL,
  "sequence" INTEGER NOT NULL,
  "fromState" TEXT,
  "toState" TEXT NOT NULL,
  "classification" TEXT NOT NULL,
  "reasonCode" TEXT NOT NULL,
  "actor" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "oroplay_reconciliation_transitions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "oro4_reconciliation_transition_ck" CHECK (
    ("fromState" IS NULL AND "toState" = 'open' AND "sequence" = 1) OR
    ("fromState" = 'open' AND "toState" IN ('open','resolved_success','resolved_rejected'))
  )
);

CREATE UNIQUE INDEX "oroplay_reconciliation_transitions_caseId_sequence_key" ON "oroplay_reconciliation_transitions"("caseId", "sequence");

CREATE TABLE "oroplay_reconciliation_resolution_decisions" (
  "id" TEXT NOT NULL,
  "siteId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "caseId" TEXT NOT NULL,
  "outcome" TEXT NOT NULL,
  "approvedBy" TEXT NOT NULL,
  "reasonCode" TEXT NOT NULL,
  "approvedAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "oroplay_reconciliation_resolution_decisions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "oro4_resolution_outcome_ck" CHECK ("outcome" IN ('succeeded','rejected'))
);

CREATE UNIQUE INDEX "oroplay_reconciliation_resolution_decisions_caseId_id_key" ON "oroplay_reconciliation_resolution_decisions"("caseId", "id");
CREATE INDEX "oroplay_reconciliation_resolution_decisions_caseId_idx" ON "oroplay_reconciliation_resolution_decisions"("caseId");

CREATE TABLE "oroplay_user_transfer_guards" (
  "id" TEXT NOT NULL,
  "siteId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT false,
  "reasonCode" TEXT,
  "orderId" TEXT,
  "transitionSeq" INTEGER NOT NULL DEFAULT 0,
  "activatedAt" TIMESTAMP(3),
  "clearedAt" TIMESTAMP(3),
  "clearedBy" TEXT,
  "clearReason" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "oroplay_user_transfer_guards_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "oro4_guard_state_ck" CHECK (
    ("active" = true AND "orderId" IS NOT NULL AND "reasonCode" IS NOT NULL AND "activatedAt" IS NOT NULL AND "clearedAt" IS NULL AND "clearedBy" IS NULL AND "clearReason" IS NULL) OR
    ("active" = false AND "orderId" IS NULL AND "reasonCode" IS NULL AND (
      ("clearedAt" IS NULL AND "clearedBy" IS NULL AND "clearReason" IS NULL) OR
      ("clearedAt" IS NOT NULL AND "clearedBy" IS NOT NULL AND "clearReason" IS NOT NULL)
    ))
  )
);

CREATE UNIQUE INDEX "oroplay_user_transfer_guards_siteId_userId_key" ON "oroplay_user_transfer_guards"("siteId", "userId");
CREATE INDEX "oroplay_user_transfer_guards_siteId_userId_active_idx" ON "oroplay_user_transfer_guards"("siteId", "userId", "active");

CREATE TABLE "oroplay_kill_switches" (
  "id" TEXT NOT NULL,
  "siteId" TEXT,
  "scope" TEXT NOT NULL,
  "scopeKey" TEXT NOT NULL,
  "operation" TEXT,
  "state" TEXT NOT NULL,
  "transitionSeq" INTEGER NOT NULL DEFAULT 0,
  "reasonCode" TEXT NOT NULL,
  "changedBy" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "oroplay_kill_switches_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "oro4_kill_switch_state_ck" CHECK ("state" IN ('open','blocked')),
  CONSTRAINT "oro4_kill_switch_scope_ck" CHECK (
    ("scope" = 'global' AND "siteId" IS NULL AND "operation" IS NULL AND "scopeKey" = 'global') OR
    ("scope" = 'site' AND "siteId" IS NOT NULL AND "operation" IS NULL AND "scopeKey" = 'site:' || "siteId") OR
    ("scope" = 'operation' AND "siteId" IS NOT NULL AND "operation" IN ('deposit','withdraw') AND "scopeKey" = 'operation:' || "siteId" || ':' || "operation")
  ),
  CONSTRAINT "oro4_kill_switch_sequence_ck" CHECK ("transitionSeq" >= 1)
);

CREATE UNIQUE INDEX "oroplay_kill_switches_scopeKey_key" ON "oroplay_kill_switches"("scopeKey");
CREATE UNIQUE INDEX "oroplay_kill_switches_id_transitionSeq_key" ON "oroplay_kill_switches"("id", "transitionSeq");
CREATE INDEX "oroplay_kill_switches_siteId_operation_idx" ON "oroplay_kill_switches"("siteId", "operation");

CREATE TABLE "oroplay_kill_switch_transitions" (
  "id" TEXT NOT NULL,
  "killSwitchId" TEXT NOT NULL,
  "sequence" INTEGER NOT NULL,
  "fromState" TEXT,
  "toState" TEXT NOT NULL,
  "reasonCode" TEXT NOT NULL,
  "actor" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "oroplay_kill_switch_transitions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "oro4_kill_switch_transition_ck" CHECK (
    ("fromState" IS NULL AND "sequence" = 1 AND "toState" IN ('open','blocked')) OR
    ("fromState" IN ('open','blocked') AND "toState" IN ('open','blocked') AND "fromState" <> "toState")
  )
);

CREATE UNIQUE INDEX "oroplay_kill_switch_transitions_killSwitchId_sequence_key" ON "oroplay_kill_switch_transitions"("killSwitchId", "sequence");

ALTER TABLE "oroplay_approval_envelopes" ADD CONSTRAINT "oroplay_approval_envelopes_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "oroplay_approval_envelopes" ADD CONSTRAINT "oroplay_approval_envelopes_siteId_userId_fkey" FOREIGN KEY ("siteId","userId") REFERENCES "users"("siteId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "oroplay_transfer_orders" ADD CONSTRAINT "oroplay_transfer_orders_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "oroplay_transfer_orders" ADD CONSTRAINT "oroplay_transfer_orders_siteId_userId_fkey" FOREIGN KEY ("siteId","userId") REFERENCES "users"("siteId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "oroplay_transfer_orders" ADD CONSTRAINT "oroplay_transfer_orders_approval_fkey" FOREIGN KEY ("siteId","userId","approvalDigest") REFERENCES "oroplay_approval_envelopes"("siteId","userId","digest") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "oroplay_approval_envelope_uses" ADD CONSTRAINT "oroplay_approval_envelope_uses_envelope_fkey" FOREIGN KEY ("siteId","userId","envelopeId","envelopeDigest") REFERENCES "oroplay_approval_envelopes"("siteId","userId","id","digest") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "oroplay_approval_envelope_uses" ADD CONSTRAINT "oroplay_approval_envelope_uses_order_fkey" FOREIGN KEY ("siteId","userId","orderId") REFERENCES "oroplay_transfer_orders"("siteId","userId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "oroplay_transfer_orders" ADD CONSTRAINT "oroplay_transfer_orders_approvalUseId_fkey" FOREIGN KEY ("siteId","userId","id","approvalUseId","approvalDigest") REFERENCES "oroplay_approval_envelope_uses"("siteId","userId","orderId","id","envelopeDigest") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE "oroplay_approval_envelope_revocations" ADD CONSTRAINT "oroplay_approval_envelope_revocations_envelope_fkey" FOREIGN KEY ("siteId","userId","envelopeId") REFERENCES "oroplay_approval_envelopes"("siteId","userId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "oroplay_transfer_attempts" ADD CONSTRAINT "oroplay_transfer_attempts_order_fkey" FOREIGN KEY ("siteId","userId","orderId") REFERENCES "oroplay_transfer_orders"("siteId","userId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "oroplay_transfer_state_transitions" ADD CONSTRAINT "oroplay_transfer_state_transitions_order_fkey" FOREIGN KEY ("siteId","userId","orderId") REFERENCES "oroplay_transfer_orders"("siteId","userId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "oroplay_transfer_state_transitions" ADD CONSTRAINT "oroplay_transfer_state_transitions_attempt_fkey" FOREIGN KEY ("siteId","userId","orderId","attemptId") REFERENCES "oroplay_transfer_attempts"("siteId","userId","orderId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "oroplay_execution_evidence" ADD CONSTRAINT "oroplay_execution_evidence_order_fkey" FOREIGN KEY ("siteId","userId","orderId") REFERENCES "oroplay_transfer_orders"("siteId","userId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "oroplay_execution_evidence" ADD CONSTRAINT "oroplay_execution_evidence_attempt_fkey" FOREIGN KEY ("siteId","userId","orderId","attemptId") REFERENCES "oroplay_transfer_attempts"("siteId","userId","orderId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "oroplay_authoritative_history_evidence" ADD CONSTRAINT "oroplay_authoritative_history_evidence_order_fkey" FOREIGN KEY ("siteId","userId","orderId") REFERENCES "oroplay_transfer_orders"("siteId","userId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "oroplay_authoritative_history_records" ADD CONSTRAINT "oroplay_authoritative_history_records_evidence_fkey" FOREIGN KEY ("siteId","userId","orderId","evidenceId") REFERENCES "oroplay_authoritative_history_evidence"("siteId","userId","orderId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "oroplay_reconciliation_cases" ADD CONSTRAINT "oroplay_reconciliation_cases_order_fkey" FOREIGN KEY ("siteId","userId","orderId") REFERENCES "oroplay_transfer_orders"("siteId","userId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "oroplay_reconciliation_cases" ADD CONSTRAINT "oroplay_reconciliation_cases_evidence_fkey" FOREIGN KEY ("siteId","userId","orderId","evidenceId") REFERENCES "oroplay_authoritative_history_evidence"("siteId","userId","orderId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "oroplay_reconciliation_transitions" ADD CONSTRAINT "oroplay_reconciliation_transitions_case_fkey" FOREIGN KEY ("siteId","userId","orderId","caseId") REFERENCES "oroplay_reconciliation_cases"("siteId","userId","orderId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "oroplay_reconciliation_resolution_decisions" ADD CONSTRAINT "oroplay_reconciliation_resolution_decisions_case_fkey" FOREIGN KEY ("siteId","userId","orderId","caseId") REFERENCES "oroplay_reconciliation_cases"("siteId","userId","orderId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "oroplay_reconciliation_cases" ADD CONSTRAINT "oroplay_reconciliation_cases_resolutionDecision_fkey" FOREIGN KEY ("id","resolutionDecisionId") REFERENCES "oroplay_reconciliation_resolution_decisions"("caseId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "oroplay_user_transfer_guards" ADD CONSTRAINT "oroplay_user_transfer_guards_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "oroplay_user_transfer_guards" ADD CONSTRAINT "oroplay_user_transfer_guards_siteId_userId_fkey" FOREIGN KEY ("siteId","userId") REFERENCES "users"("siteId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "oroplay_user_transfer_guards" ADD CONSTRAINT "oroplay_user_transfer_guards_order_fkey" FOREIGN KEY ("siteId","userId","orderId") REFERENCES "oroplay_transfer_orders"("siteId","userId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "oroplay_kill_switches" ADD CONSTRAINT "oroplay_kill_switches_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "oroplay_kill_switch_transitions" ADD CONSTRAINT "oroplay_kill_switch_transitions_killSwitchId_fkey" FOREIGN KEY ("killSwitchId") REFERENCES "oroplay_kill_switches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE FUNCTION "oro4_reject_mutation"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'ORO-4 immutable/append-only row cannot be changed';
END;
$$;

CREATE TRIGGER "oro4_approval_immutable" BEFORE UPDATE OR DELETE ON "oroplay_approval_envelopes" FOR EACH ROW EXECUTE FUNCTION "oro4_reject_mutation"();
CREATE TRIGGER "oro4_approval_use_append_only" BEFORE UPDATE OR DELETE ON "oroplay_approval_envelope_uses" FOR EACH ROW EXECUTE FUNCTION "oro4_reject_mutation"();
CREATE TRIGGER "oro4_approval_revocation_append_only" BEFORE UPDATE OR DELETE ON "oroplay_approval_envelope_revocations" FOR EACH ROW EXECUTE FUNCTION "oro4_reject_mutation"();
CREATE TRIGGER "oro4_order_transition_append_only" BEFORE UPDATE OR DELETE ON "oroplay_transfer_state_transitions" FOR EACH ROW EXECUTE FUNCTION "oro4_reject_mutation"();
CREATE TRIGGER "oro4_execution_evidence_append_only" BEFORE UPDATE OR DELETE ON "oroplay_execution_evidence" FOR EACH ROW EXECUTE FUNCTION "oro4_reject_mutation"();
CREATE TRIGGER "oro4_history_evidence_append_only" BEFORE UPDATE OR DELETE ON "oroplay_authoritative_history_evidence" FOR EACH ROW EXECUTE FUNCTION "oro4_reject_mutation"();
CREATE TRIGGER "oro4_history_record_append_only" BEFORE UPDATE OR DELETE ON "oroplay_authoritative_history_records" FOR EACH ROW EXECUTE FUNCTION "oro4_reject_mutation"();
CREATE TRIGGER "oro4_reconciliation_transition_append_only" BEFORE UPDATE OR DELETE ON "oroplay_reconciliation_transitions" FOR EACH ROW EXECUTE FUNCTION "oro4_reject_mutation"();
CREATE TRIGGER "oro4_resolution_decision_append_only" BEFORE UPDATE OR DELETE ON "oroplay_reconciliation_resolution_decisions" FOR EACH ROW EXECUTE FUNCTION "oro4_reject_mutation"();
CREATE TRIGGER "oro4_kill_switch_transition_append_only" BEFORE UPDATE OR DELETE ON "oroplay_kill_switch_transitions" FOR EACH ROW EXECUTE FUNCTION "oro4_reject_mutation"();

CREATE FUNCTION "oro4_enforce_projection_immutability"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME = 'oroplay_transfer_orders' AND (
    OLD."id", OLD."siteId", OLD."userId", OLD."intentKey", OLD."provider", OLD."orderNo",
    OLD."operation", OLD."businessReference", OLD."amount", OLD."currency",
    OLD."approvalDigest", OLD."approvalUseId", OLD."maxPreDispatchAttempts", OLD."createdAt"
  ) IS DISTINCT FROM (
    NEW."id", NEW."siteId", NEW."userId", NEW."intentKey", NEW."provider", NEW."orderNo",
    NEW."operation", NEW."businessReference", NEW."amount", NEW."currency",
    NEW."approvalDigest", NEW."approvalUseId", NEW."maxPreDispatchAttempts", NEW."createdAt"
  ) THEN
    RAISE EXCEPTION 'ORO-4 transfer order immutable identity cannot be changed';
  ELSIF TG_TABLE_NAME = 'oroplay_transfer_attempts' AND (
    OLD."id", OLD."siteId", OLD."userId", OLD."orderId", OLD."attemptNo",
    OLD."claimToken", OLD."claimedBy", OLD."createdAt"
  ) IS DISTINCT FROM (
    NEW."id", NEW."siteId", NEW."userId", NEW."orderId", NEW."attemptNo",
    NEW."claimToken", NEW."claimedBy", NEW."createdAt"
  ) THEN
    RAISE EXCEPTION 'ORO-4 transfer attempt immutable identity cannot be changed';
  ELSIF TG_TABLE_NAME = 'oroplay_reconciliation_cases' AND (
    OLD."id", OLD."siteId", OLD."userId", OLD."orderId", OLD."createdAt", OLD."openedAt"
  ) IS DISTINCT FROM (
    NEW."id", NEW."siteId", NEW."userId", NEW."orderId", NEW."createdAt", NEW."openedAt"
  ) THEN
    RAISE EXCEPTION 'ORO-4 reconciliation case immutable identity cannot be changed';
  ELSIF TG_TABLE_NAME = 'oroplay_user_transfer_guards' AND (
    OLD."id", OLD."siteId", OLD."userId", OLD."createdAt"
  ) IS DISTINCT FROM (
    NEW."id", NEW."siteId", NEW."userId", NEW."createdAt"
  ) THEN
    RAISE EXCEPTION 'ORO-4 user guard immutable identity cannot be changed';
  ELSIF TG_TABLE_NAME = 'oroplay_kill_switches' AND (
    OLD."id", OLD."siteId", OLD."scope", OLD."scopeKey", OLD."operation", OLD."createdAt"
  ) IS DISTINCT FROM (
    NEW."id", NEW."siteId", NEW."scope", NEW."scopeKey", NEW."operation", NEW."createdAt"
  ) THEN
    RAISE EXCEPTION 'ORO-4 kill-switch immutable scope cannot be changed';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "oro4_order_projection_immutable" BEFORE UPDATE ON "oroplay_transfer_orders" FOR EACH ROW EXECUTE FUNCTION "oro4_enforce_projection_immutability"();
CREATE TRIGGER "oro4_attempt_projection_immutable" BEFORE UPDATE ON "oroplay_transfer_attempts" FOR EACH ROW EXECUTE FUNCTION "oro4_enforce_projection_immutability"();
CREATE TRIGGER "oro4_reconciliation_projection_immutable" BEFORE UPDATE ON "oroplay_reconciliation_cases" FOR EACH ROW EXECUTE FUNCTION "oro4_enforce_projection_immutability"();
CREATE TRIGGER "oro4_guard_projection_immutable" BEFORE UPDATE ON "oroplay_user_transfer_guards" FOR EACH ROW EXECUTE FUNCTION "oro4_enforce_projection_immutability"();
CREATE TRIGGER "oro4_kill_switch_projection_immutable" BEFORE UPDATE ON "oroplay_kill_switches" FOR EACH ROW EXECUTE FUNCTION "oro4_enforce_projection_immutability"();
CREATE TRIGGER "oro4_order_projection_no_delete" BEFORE DELETE ON "oroplay_transfer_orders" FOR EACH ROW EXECUTE FUNCTION "oro4_reject_mutation"();
CREATE TRIGGER "oro4_attempt_projection_no_delete" BEFORE DELETE ON "oroplay_transfer_attempts" FOR EACH ROW EXECUTE FUNCTION "oro4_reject_mutation"();
CREATE TRIGGER "oro4_reconciliation_projection_no_delete" BEFORE DELETE ON "oroplay_reconciliation_cases" FOR EACH ROW EXECUTE FUNCTION "oro4_reject_mutation"();
CREATE TRIGGER "oro4_guard_projection_no_delete" BEFORE DELETE ON "oroplay_user_transfer_guards" FOR EACH ROW EXECUTE FUNCTION "oro4_reject_mutation"();
CREATE TRIGGER "oro4_kill_switch_projection_no_delete" BEFORE DELETE ON "oroplay_kill_switches" FOR EACH ROW EXECUTE FUNCTION "oro4_reject_mutation"();

CREATE FUNCTION "oro4_approval_single_disposition"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM 1 FROM "oroplay_approval_envelopes" WHERE "id" = NEW."envelopeId" FOR UPDATE;
  IF TG_TABLE_NAME = 'oroplay_approval_envelope_uses' AND EXISTS (
    SELECT 1 FROM "oroplay_approval_envelope_revocations" WHERE "envelopeId" = NEW."envelopeId"
  ) THEN
    RAISE EXCEPTION 'revoked ORO-4 approval cannot be consumed';
  END IF;
  IF TG_TABLE_NAME = 'oroplay_approval_envelope_revocations' AND EXISTS (
    SELECT 1 FROM "oroplay_approval_envelope_uses" WHERE "envelopeId" = NEW."envelopeId"
  ) THEN
    RAISE EXCEPTION 'consumed ORO-4 approval cannot be revoked';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "oro4_approval_use_exclusive" BEFORE INSERT ON "oroplay_approval_envelope_uses" FOR EACH ROW EXECUTE FUNCTION "oro4_approval_single_disposition"();
CREATE TRIGGER "oro4_approval_revocation_exclusive" BEFORE INSERT ON "oroplay_approval_envelope_revocations" FOR EACH ROW EXECUTE FUNCTION "oro4_approval_single_disposition"();
