-- CreateTable
CREATE TABLE "system_audit_logs" (
    "id" TEXT NOT NULL,
    "site_id" TEXT NOT NULL,
    "user_id" TEXT,
    "category" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'info',
    "channel" TEXT,
    "reference_type" TEXT,
    "reference_id" TEXT,
    "amount" DECIMAL(18,2),
    "ip" TEXT,
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "system_audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "system_audit_logs_site_id_category_idx" ON "system_audit_logs"("site_id", "category");

-- CreateIndex
CREATE INDEX "system_audit_logs_site_id_created_at_idx" ON "system_audit_logs"("site_id", "created_at");

-- CreateIndex
CREATE INDEX "system_audit_logs_user_id_idx" ON "system_audit_logs"("user_id");

-- AddForeignKey
ALTER TABLE "system_audit_logs" ADD CONSTRAINT "system_audit_logs_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
