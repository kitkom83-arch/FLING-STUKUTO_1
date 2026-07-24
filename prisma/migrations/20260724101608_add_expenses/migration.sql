-- CreateTable
CREATE TABLE "expenses" (
    "id" TEXT NOT NULL,
    "site_id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'ทั่วไป',
    "note" TEXT,
    "amount" DECIMAL(18,2) NOT NULL DEFAULT 0.00,
    "items" JSONB,
    "expense_date" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'recorded',
    "created_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "expenses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "expenses_site_id_idx" ON "expenses"("site_id");

-- CreateIndex
CREATE INDEX "expenses_site_id_expense_date_idx" ON "expenses"("site_id", "expense_date");

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
