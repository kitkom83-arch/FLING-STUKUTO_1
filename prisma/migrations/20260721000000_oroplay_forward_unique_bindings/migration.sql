CREATE UNIQUE INDEX IF NOT EXISTS "oroplay_transfer_orders_approval_binding_key"
ON "oroplay_transfer_orders"("siteId", "userId", "id", "approvalUseId", "approvalDigest");

CREATE UNIQUE INDEX IF NOT EXISTS "oroplay_approval_envelope_uses_siteId_userId_envelopeId_envelopeDigest_key"
ON "oroplay_approval_envelope_uses"("siteId", "userId", "envelopeId", "envelopeDigest");

CREATE UNIQUE INDEX IF NOT EXISTS "oroplay_approval_envelope_uses_siteId_userId_orderId_key"
ON "oroplay_approval_envelope_uses"("siteId", "userId", "orderId");

CREATE UNIQUE INDEX IF NOT EXISTS "oroplay_approval_envelope_revocations_siteId_userId_envelopeId_key"
ON "oroplay_approval_envelope_revocations"("siteId", "userId", "envelopeId");

CREATE UNIQUE INDEX IF NOT EXISTS "oroplay_reconciliation_cases_evidence_binding_key"
ON "oroplay_reconciliation_cases"("siteId", "userId", "orderId", "evidenceId");

CREATE UNIQUE INDEX IF NOT EXISTS "oroplay_reconciliation_cases_resolution_binding_key"
ON "oroplay_reconciliation_cases"("id", "resolutionDecisionId");
