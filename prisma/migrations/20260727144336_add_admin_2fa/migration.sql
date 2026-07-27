-- AlterTable
ALTER TABLE "admins" ADD COLUMN     "telegram_chat_id" TEXT,
ADD COLUMN     "totp_pending_secret" TEXT,
ADD COLUMN     "totp_secret" TEXT,
ADD COLUMN     "two_factor_backup_codes" JSONB,
ADD COLUMN     "two_factor_enabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "two_factor_method" TEXT;
