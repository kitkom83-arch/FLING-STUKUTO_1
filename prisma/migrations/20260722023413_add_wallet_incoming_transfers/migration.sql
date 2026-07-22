-- CreateTable
CREATE TABLE "wallet_incoming_transfers" (
    "id" TEXT NOT NULL,
    "site_id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "provider_ref" TEXT NOT NULL,
    "event_type" TEXT,
    "amount" DECIMAL(18,2) NOT NULL,
    "sender_mobile" TEXT,
    "sender_name" TEXT,
    "channel" TEXT,
    "message" TEXT,
    "received_at" TIMESTAMP(3),
    "matched" BOOLEAN NOT NULL DEFAULT false,
    "deposit_id" TEXT,
    "raw_payload" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "wallet_incoming_transfers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "wallet_incoming_transfers_site_id_provider_matched_idx" ON "wallet_incoming_transfers"("site_id", "provider", "matched");

-- CreateIndex
CREATE INDEX "wallet_incoming_transfers_site_id_amount_matched_idx" ON "wallet_incoming_transfers"("site_id", "amount", "matched");

-- CreateIndex
CREATE UNIQUE INDEX "wallet_incoming_transfers_site_id_provider_provider_ref_key" ON "wallet_incoming_transfers"("site_id", "provider", "provider_ref");

-- AddForeignKey
ALTER TABLE "wallet_incoming_transfers" ADD CONSTRAINT "wallet_incoming_transfers_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
