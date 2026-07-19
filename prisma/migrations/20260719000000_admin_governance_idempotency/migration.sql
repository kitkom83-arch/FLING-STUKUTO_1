-- Review-only draft. Execute only through the approved guarded migration gate.
CREATE TYPE "AdminGovernanceRequestStatus" AS ENUM ('pending', 'executing', 'completed', 'rejected');

CREATE TABLE "admin_governance_requests" (
    "id" TEXT NOT NULL,
    "site_id" TEXT NOT NULL,
    "idempotency_key" TEXT NOT NULL,
    "request_hash" TEXT NOT NULL,
    "operation" TEXT NOT NULL,
    "target_id" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "action_payload" JSONB NOT NULL,
    "status" "AdminGovernanceRequestStatus" NOT NULL DEFAULT 'pending',
    "maker_admin_id" TEXT NOT NULL,
    "approver_admin_id" TEXT,
    "decision_reason" TEXT,
    "correlation_id" TEXT,
    "decision_correlation_id" TEXT,
    "result" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "execution_started_at" TIMESTAMP(3),
    "decision_at" TIMESTAMP(3),
    "completed_at" TIMESTAMP(3),
    "rejected_at" TIMESTAMP(3),
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "admin_governance_requests_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "admin_governance_requests_site_id_idempotency_key_key"
ON "admin_governance_requests"("site_id", "idempotency_key");

CREATE INDEX "admin_governance_requests_site_id_status_created_at_idx"
ON "admin_governance_requests"("site_id", "status", "created_at");

CREATE INDEX "admin_governance_requests_maker_admin_id_created_at_idx"
ON "admin_governance_requests"("maker_admin_id", "created_at");

ALTER TABLE "admin_governance_requests"
ADD CONSTRAINT "admin_governance_requests_site_id_fkey"
FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "admin_governance_requests"
ADD CONSTRAINT "admin_governance_requests_maker_admin_id_fkey"
FOREIGN KEY ("maker_admin_id") REFERENCES "admins"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "admin_governance_requests"
ADD CONSTRAINT "admin_governance_requests_approver_admin_id_fkey"
FOREIGN KEY ("approver_admin_id") REFERENCES "admins"("id") ON DELETE SET NULL ON UPDATE CASCADE;
