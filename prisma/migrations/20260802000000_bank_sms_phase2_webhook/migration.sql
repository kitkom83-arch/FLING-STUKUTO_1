-- Bank SMS Phase 2: generic webhook (Flow B) + per-account/webhook matchMode.
-- Makes SMS-device columns nullable (webhook events have no device/account),
-- adds source/raw_text/webhook_id to events, and a new bank_sms_webhooks table.

-- 1) bank_sms_accounts: per-account match mode (auto credit vs manual approve).
ALTER TABLE "bank_sms_accounts" ADD COLUMN "match_mode" TEXT NOT NULL DEFAULT 'manual';

-- 2) bank_sms_events: new columns + relax NOT NULL on device/account.
ALTER TABLE "bank_sms_events" ADD COLUMN "source" TEXT NOT NULL DEFAULT 'SMS';
ALTER TABLE "bank_sms_events" ADD COLUMN "webhook_id" TEXT;
ALTER TABLE "bank_sms_events" ADD COLUMN "raw_text" TEXT;
ALTER TABLE "bank_sms_events" ALTER COLUMN "device_id" DROP NOT NULL;
ALTER TABLE "bank_sms_events" ALTER COLUMN "bank_account_id" DROP NOT NULL;

-- 3) Dedupe is now global by body_hash (webhook has no device).
DROP INDEX IF EXISTS "bank_sms_events_device_id_body_hash_key";
CREATE UNIQUE INDEX "bank_sms_events_body_hash_key" ON "bank_sms_events"("body_hash");
CREATE INDEX "bank_sms_events_webhook_id_idx" ON "bank_sms_events"("webhook_id");

-- 4) Device/account FKs become optional -> ON DELETE SET NULL.
ALTER TABLE "bank_sms_events" DROP CONSTRAINT "bank_sms_events_device_id_fkey";
ALTER TABLE "bank_sms_events" ADD CONSTRAINT "bank_sms_events_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "bank_sms_devices"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "bank_sms_events" DROP CONSTRAINT "bank_sms_events_bank_account_id_fkey";
ALTER TABLE "bank_sms_events" ADD CONSTRAINT "bank_sms_events_bank_account_id_fkey" FOREIGN KEY ("bank_account_id") REFERENCES "bank_sms_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 5) Generic webhook sources (Flow B).
CREATE TABLE "bank_sms_webhooks" (
    "id" TEXT NOT NULL,
    "site_id" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "match_mode" TEXT NOT NULL DEFAULT 'manual',
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "last_seen" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "bank_sms_webhooks_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "bank_sms_webhooks_token_key" ON "bank_sms_webhooks"("token");
CREATE INDEX "bank_sms_webhooks_site_id_idx" ON "bank_sms_webhooks"("site_id");

ALTER TABLE "bank_sms_webhooks" ADD CONSTRAINT "bank_sms_webhooks_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "bank_sms_events" ADD CONSTRAINT "bank_sms_events_webhook_id_fkey" FOREIGN KEY ("webhook_id") REFERENCES "bank_sms_webhooks"("id") ON DELETE SET NULL ON UPDATE CASCADE;
