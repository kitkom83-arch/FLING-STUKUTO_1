-- Two-wallet system (Cash + Bonus) to prevent bonus turnover abuse.
-- Splits the single wallet balance into a free Cash wallet and a locked Bonus wallet.

-- AlterTable: wallet_accounts — add cash / bonus / frozen balances
ALTER TABLE "wallet_accounts" ADD COLUMN     "cashBalance" DECIMAL(18,2) NOT NULL DEFAULT 0.00;
ALTER TABLE "wallet_accounts" ADD COLUMN     "bonusBalance" DECIMAL(18,2) NOT NULL DEFAULT 0.00;
ALTER TABLE "wallet_accounts" ADD COLUMN     "frozenCashBalance" DECIMAL(18,2) NOT NULL DEFAULT 0.00;

-- Backfill: existing single balance is free (no active promo lock) -> treat as cash.
UPDATE "wallet_accounts" SET "cashBalance" = "balance" WHERE "cashBalance" = 0.00;

-- AlterTable: wallet_ledgers — tag which wallet each movement touched
ALTER TABLE "wallet_ledgers" ADD COLUMN     "wallet_kind" TEXT NOT NULL DEFAULT 'cash';

-- AlterTable: promotions — turnover method + withdraw-cap multiplier
ALTER TABLE "promotions" ADD COLUMN     "turnoverMethod" TEXT;
ALTER TABLE "promotions" ADD COLUMN     "maxWithdrawMultiplier" DECIMAL(18,2);

-- AlterTable: turnover_requirements — snapshot credit base + resolved withdraw cap
-- creditBase   = deposit + bonus at claim time (audit + cap base)
-- maxWithdrawCap = resolved withdraw ceiling in baht (NULL = ไม่อั้น / unlimited)
ALTER TABLE "turnover_requirements" ADD COLUMN     "creditBase" DECIMAL(18,2);
ALTER TABLE "turnover_requirements" ADD COLUMN     "maxWithdrawCap" DECIMAL(18,2);
