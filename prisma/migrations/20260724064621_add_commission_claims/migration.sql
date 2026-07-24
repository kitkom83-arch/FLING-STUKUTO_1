-- CreateTable
CREATE TABLE "commission_claims" (
    "id" TEXT NOT NULL,
    "site_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "period_type" TEXT NOT NULL,
    "period_key" TEXT NOT NULL,
    "basis" TEXT NOT NULL DEFAULT 'turnover',
    "base_amount" DECIMAL(18,2) NOT NULL DEFAULT 0.00,
    "commission_percent" DECIMAL(9,4) NOT NULL DEFAULT 0.00,
    "commission_amount" DECIMAL(18,2) NOT NULL DEFAULT 0.00,
    "downline_count" INTEGER NOT NULL DEFAULT 0,
    "bonus_type" TEXT NOT NULL DEFAULT 'credit',
    "status" TEXT NOT NULL DEFAULT 'claimed',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "commission_claims_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "commission_claims_site_id_idx" ON "commission_claims"("site_id");

-- CreateIndex
CREATE UNIQUE INDEX "commission_claims_user_id_period_type_period_key_key" ON "commission_claims"("user_id", "period_type", "period_key");

-- AddForeignKey
ALTER TABLE "commission_claims" ADD CONSTRAINT "commission_claims_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commission_claims" ADD CONSTRAINT "commission_claims_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
