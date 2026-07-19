-- Review-only draft. Execute only through the approved guarded migration gate.
ALTER TABLE "deposit_transactions"
ADD COLUMN "idempotency_key" TEXT,
ADD COLUMN "request_hash" TEXT;

ALTER TABLE "withdraw_transactions"
ADD COLUMN "idempotency_key" TEXT,
ADD COLUMN "request_hash" TEXT;

ALTER TABLE "wallet_ledgers"
ADD COLUMN "currency" TEXT NOT NULL DEFAULT 'THB';

CREATE UNIQUE INDEX "deposit_transactions_site_id_user_id_idempotency_key_key"
ON "deposit_transactions"("site_id", "user_id", "idempotency_key");

CREATE UNIQUE INDEX "withdraw_transactions_site_id_user_id_idempotency_key_key"
ON "withdraw_transactions"("site_id", "user_id", "idempotency_key");

CREATE UNIQUE INDEX "wallet_ledgers_site_id_reference_type_reference_id_type_key"
ON "wallet_ledgers"("site_id", "reference_type", "reference_id", "type");

CREATE TABLE "financial_callback_receipts" (
    "id" TEXT NOT NULL,
    "site_id" TEXT NOT NULL,
    "provider_code" TEXT NOT NULL,
    "event_id" TEXT NOT NULL,
    "payload_hash" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'processing',
    "result" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMP(3),

    CONSTRAINT "financial_callback_receipts_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "financial_callback_receipts_site_id_provider_code_event_id_key"
ON "financial_callback_receipts"("site_id", "provider_code", "event_id");

CREATE INDEX "financial_callback_receipts_site_id_status_created_at_idx"
ON "financial_callback_receipts"("site_id", "status", "created_at");

ALTER TABLE "financial_callback_receipts"
ADD CONSTRAINT "financial_callback_receipts_site_id_fkey"
FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

UPDATE "financial_callback_receipts"
SET "status" = 'processing'
WHERE "status" = 'received';

ALTER TABLE "financial_callback_receipts"
ADD CONSTRAINT "financial_callback_receipts_status_check"
CHECK ("status" IN ('processing', 'completed', 'rejected'));

CREATE FUNCTION "reject_wallet_ledger_mutation"()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'wallet_ledgers is append-only';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "wallet_ledgers_reject_update"
BEFORE UPDATE ON "wallet_ledgers"
FOR EACH ROW EXECUTE FUNCTION "reject_wallet_ledger_mutation"();

CREATE TRIGGER "wallet_ledgers_reject_delete"
BEFORE DELETE ON "wallet_ledgers"
FOR EACH ROW EXECUTE FUNCTION "reject_wallet_ledger_mutation"();
