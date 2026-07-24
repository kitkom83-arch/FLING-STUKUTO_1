-- CreateTable
CREATE TABLE "tournaments" (
    "id" TEXT NOT NULL,
    "site_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "metric" TEXT NOT NULL DEFAULT 'turnover',
    "min_amount" DECIMAL(18,2) NOT NULL DEFAULT 0.00,
    "start_at" TIMESTAMP(3) NOT NULL,
    "end_at" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "max_ranks" INTEGER NOT NULL DEFAULT 100,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tournaments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tournament_rewards" (
    "id" TEXT NOT NULL,
    "tournament_id" TEXT NOT NULL,
    "start_rank" INTEGER NOT NULL,
    "end_rank" INTEGER NOT NULL,
    "reward_type" TEXT NOT NULL DEFAULT 'credit',
    "amount" DECIMAL(18,2) NOT NULL DEFAULT 0.00,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tournament_rewards_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tournament_claims" (
    "id" TEXT NOT NULL,
    "site_id" TEXT NOT NULL,
    "tournament_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "rank" INTEGER NOT NULL,
    "score" DECIMAL(18,2) NOT NULL DEFAULT 0.00,
    "reward_type" TEXT NOT NULL DEFAULT 'credit',
    "amount" DECIMAL(18,2) NOT NULL DEFAULT 0.00,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tournament_claims_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "tournaments_site_id_idx" ON "tournaments"("site_id");

-- CreateIndex
CREATE INDEX "tournament_rewards_tournament_id_idx" ON "tournament_rewards"("tournament_id");

-- CreateIndex
CREATE INDEX "tournament_claims_site_id_idx" ON "tournament_claims"("site_id");

-- CreateIndex
CREATE UNIQUE INDEX "tournament_claims_tournament_id_user_id_key" ON "tournament_claims"("tournament_id", "user_id");

-- AddForeignKey
ALTER TABLE "tournaments" ADD CONSTRAINT "tournaments_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tournament_rewards" ADD CONSTRAINT "tournament_rewards_tournament_id_fkey" FOREIGN KEY ("tournament_id") REFERENCES "tournaments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tournament_claims" ADD CONSTRAINT "tournament_claims_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tournament_claims" ADD CONSTRAINT "tournament_claims_tournament_id_fkey" FOREIGN KEY ("tournament_id") REFERENCES "tournaments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tournament_claims" ADD CONSTRAINT "tournament_claims_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
