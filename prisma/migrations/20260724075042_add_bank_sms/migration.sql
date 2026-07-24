-- CreateTable
CREATE TABLE "bank_sms_devices" (
    "id" TEXT NOT NULL,
    "site_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "secret" TEXT NOT NULL,
    "app_version" TEXT,
    "last_heartbeat" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "bank_sms_devices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bank_sms_accounts" (
    "id" TEXT NOT NULL,
    "site_id" TEXT NOT NULL,
    "device_id" TEXT,
    "bank_code" TEXT NOT NULL,
    "account_alias" TEXT NOT NULL,
    "account_last4" TEXT NOT NULL,
    "allowed_sender" TEXT,
    "status" TEXT NOT NULL DEFAULT 'SHADOW',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "bank_sms_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bank_sms_events" (
    "id" TEXT NOT NULL,
    "site_id" TEXT NOT NULL,
    "device_id" TEXT NOT NULL,
    "bank_account_id" TEXT NOT NULL,
    "bank_code" TEXT NOT NULL,
    "sender" TEXT NOT NULL,
    "amount_cents" INTEGER,
    "currency" TEXT NOT NULL DEFAULT 'THB',
    "account_last4" TEXT,
    "body_hash" TEXT NOT NULL,
    "redacted_body" TEXT,
    "parse_confidence" TEXT NOT NULL DEFAULT 'LOW',
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "matched_deposit_id" TEXT,
    "received_at_device" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bank_sms_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "bank_sms_devices_site_id_idx" ON "bank_sms_devices"("site_id");

-- CreateIndex
CREATE INDEX "bank_sms_accounts_site_id_idx" ON "bank_sms_accounts"("site_id");

-- CreateIndex
CREATE UNIQUE INDEX "bank_sms_accounts_site_id_bank_code_account_last4_key" ON "bank_sms_accounts"("site_id", "bank_code", "account_last4");

-- CreateIndex
CREATE INDEX "bank_sms_events_site_id_idx" ON "bank_sms_events"("site_id");

-- CreateIndex
CREATE INDEX "bank_sms_events_bank_account_id_idx" ON "bank_sms_events"("bank_account_id");

-- CreateIndex
CREATE UNIQUE INDEX "bank_sms_events_device_id_body_hash_key" ON "bank_sms_events"("device_id", "body_hash");

-- AddForeignKey
ALTER TABLE "bank_sms_devices" ADD CONSTRAINT "bank_sms_devices_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bank_sms_accounts" ADD CONSTRAINT "bank_sms_accounts_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bank_sms_accounts" ADD CONSTRAINT "bank_sms_accounts_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "bank_sms_devices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bank_sms_events" ADD CONSTRAINT "bank_sms_events_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bank_sms_events" ADD CONSTRAINT "bank_sms_events_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "bank_sms_devices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bank_sms_events" ADD CONSTRAINT "bank_sms_events_bank_account_id_fkey" FOREIGN KEY ("bank_account_id") REFERENCES "bank_sms_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
