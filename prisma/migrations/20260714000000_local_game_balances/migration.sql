-- Local/mock game balance ledger for member game transfers.
-- This migration does not contact external providers and has no production-money behavior.

CREATE TABLE "game_balances" (
    "id" TEXT NOT NULL,
    "siteId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "balance" DECIMAL(18,2) NOT NULL DEFAULT 0.00,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "game_balances_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "game_balances_siteId_userId_provider_key"
ON "game_balances"("siteId", "userId", "provider");

CREATE INDEX "game_balances_siteId_idx" ON "game_balances"("siteId");
CREATE INDEX "game_balances_userId_idx" ON "game_balances"("userId");

ALTER TABLE "game_balances"
ADD CONSTRAINT "game_balances_siteId_fkey"
FOREIGN KEY ("siteId") REFERENCES "sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "game_balances"
ADD CONSTRAINT "game_balances_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
