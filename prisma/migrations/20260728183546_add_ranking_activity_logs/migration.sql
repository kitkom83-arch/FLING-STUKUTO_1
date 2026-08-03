-- CreateTable
CREATE TABLE "ranking_activity_logs" (
    "id" TEXT NOT NULL,
    "site_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "points" DECIMAL(18,2) NOT NULL DEFAULT 0.00,
    "ref_type" TEXT,
    "ref_id" TEXT,
    "note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ranking_activity_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ranking_activity_logs_site_id_user_id_idx" ON "ranking_activity_logs"("site_id", "user_id");

-- CreateIndex
CREATE INDEX "ranking_activity_logs_site_id_source_idx" ON "ranking_activity_logs"("site_id", "source");

-- AddForeignKey
ALTER TABLE "ranking_activity_logs" ADD CONSTRAINT "ranking_activity_logs_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ranking_activity_logs" ADD CONSTRAINT "ranking_activity_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
