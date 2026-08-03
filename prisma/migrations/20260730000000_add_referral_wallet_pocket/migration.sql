-- Referral wallet pocket.
-- Adds a dedicated `referralBalance` pocket to wallet_accounts so referral /
-- affiliate commission is kept separate from the main cash wallet and can carry
-- its own withdraw rules (min/max withdraw, turnover, withdraw cap) configured
-- in the admin "กระเป๋าแนะนำเพื่อน" tab.
--
-- Safe + additive: NOT NULL with DEFAULT 0.00 so every existing row keeps a
-- zero referral balance and nothing is back-filled or moved.

ALTER TABLE "wallet_accounts" ADD COLUMN "referralBalance" DECIMAL(18,2) NOT NULL DEFAULT 0.00;
