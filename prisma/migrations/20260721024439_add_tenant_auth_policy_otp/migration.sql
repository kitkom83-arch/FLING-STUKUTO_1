-- CreateTable
CREATE TABLE "tenant_auth_policies" (
    "id" TEXT NOT NULL,
    "site_id" TEXT NOT NULL,
    "phone_signup_enabled" BOOLEAN NOT NULL DEFAULT true,
    "signup_otp_mode" TEXT NOT NULL DEFAULT 'DISABLED',
    "phone_login_mode" TEXT NOT NULL DEFAULT 'PASSWORD',
    "otp_provider" TEXT NOT NULL DEFAULT 'local_mock',
    "otp_environment" TEXT NOT NULL DEFAULT 'test',
    "google_enabled" BOOLEAN NOT NULL DEFAULT false,
    "line_enabled" BOOLEAN NOT NULL DEFAULT false,
    "telegram_enabled" BOOLEAN NOT NULL DEFAULT false,
    "profile_completion_required" BOOLEAN NOT NULL DEFAULT false,
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tenant_auth_policies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "otp_challenges" (
    "id" TEXT NOT NULL,
    "site_id" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "code_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "max_attempts" INTEGER NOT NULL DEFAULT 5,
    "consumed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "otp_challenges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auth_event_logs" (
    "id" TEXT NOT NULL,
    "site_id" TEXT NOT NULL,
    "phone" TEXT,
    "event" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "provider" TEXT NOT NULL DEFAULT 'local',
    "ip" TEXT,
    "detail" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "auth_event_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "tenant_auth_policies_site_id_key" ON "tenant_auth_policies"("site_id");

-- CreateIndex
CREATE INDEX "otp_challenges_site_id_phone_purpose_idx" ON "otp_challenges"("site_id", "phone", "purpose");

-- CreateIndex
CREATE INDEX "otp_challenges_expires_at_idx" ON "otp_challenges"("expires_at");

-- CreateIndex
CREATE INDEX "auth_event_logs_site_id_event_idx" ON "auth_event_logs"("site_id", "event");

-- CreateIndex
CREATE INDEX "auth_event_logs_site_id_created_at_idx" ON "auth_event_logs"("site_id", "created_at");

-- AddForeignKey
ALTER TABLE "tenant_auth_policies" ADD CONSTRAINT "tenant_auth_policies_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "otp_challenges" ADD CONSTRAINT "otp_challenges_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auth_event_logs" ADD CONSTRAINT "auth_event_logs_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
