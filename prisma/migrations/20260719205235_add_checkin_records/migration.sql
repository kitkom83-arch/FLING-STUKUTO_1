-- AlterTable
ALTER TABLE "game_balances" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- CreateTable
CREATE TABLE "checkin_records" (
    "id" TEXT NOT NULL,
    "site_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "checkin_date" TEXT NOT NULL,
    "day_index" INTEGER NOT NULL,
    "reward_type" TEXT NOT NULL DEFAULT 'point',
    "reward_amount" DECIMAL(18,2) NOT NULL DEFAULT 0.00,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "checkin_records_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "checkin_records_site_id_idx" ON "checkin_records"("site_id");

-- CreateIndex
CREATE INDEX "checkin_records_user_id_idx" ON "checkin_records"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "checkin_records_user_id_checkin_date_key" ON "checkin_records"("user_id", "checkin_date");

-- AddForeignKey
ALTER TABLE "checkin_records" ADD CONSTRAINT "checkin_records_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "checkin_records" ADD CONSTRAINT "checkin_records_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
