-- CreateTable
CREATE TABLE "activity_configs" (
    "id" TEXT NOT NULL,
    "site_id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "value" JSONB NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "activity_configs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "activity_configs_site_id_idx" ON "activity_configs"("site_id");

-- CreateIndex
CREATE UNIQUE INDEX "activity_configs_site_id_key_key" ON "activity_configs"("site_id", "key");

-- AddForeignKey
ALTER TABLE "activity_configs" ADD CONSTRAINT "activity_configs_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
