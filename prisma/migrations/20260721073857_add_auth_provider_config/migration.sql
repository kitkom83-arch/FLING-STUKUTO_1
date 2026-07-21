-- CreateTable
CREATE TABLE "auth_provider_configs" (
    "id" TEXT NOT NULL,
    "site_id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "environment" TEXT NOT NULL DEFAULT 'test',
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "public_config_json" JSONB,
    "last_tested_at" TIMESTAMP(3),
    "last_test_status" TEXT,
    "last_test_error" TEXT,
    "activated_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "auth_provider_configs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auth_provider_secrets" (
    "id" TEXT NOT NULL,
    "site_id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "ciphertext" TEXT NOT NULL,
    "iv" TEXT NOT NULL,
    "auth_tag" TEXT NOT NULL,
    "mask_hint" TEXT,
    "updated_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "auth_provider_secrets_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "auth_provider_configs_site_id_idx" ON "auth_provider_configs"("site_id");

-- CreateIndex
CREATE UNIQUE INDEX "auth_provider_configs_site_id_provider_key" ON "auth_provider_configs"("site_id", "provider");

-- CreateIndex
CREATE INDEX "auth_provider_secrets_site_id_idx" ON "auth_provider_secrets"("site_id");

-- CreateIndex
CREATE UNIQUE INDEX "auth_provider_secrets_site_id_provider_key" ON "auth_provider_secrets"("site_id", "provider");

-- AddForeignKey
ALTER TABLE "auth_provider_configs" ADD CONSTRAINT "auth_provider_configs_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auth_provider_secrets" ADD CONSTRAINT "auth_provider_secrets_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
