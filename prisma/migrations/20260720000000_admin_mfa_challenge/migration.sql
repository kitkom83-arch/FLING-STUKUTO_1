ALTER TABLE "admins"
  ADD COLUMN "mfa_code_hash" TEXT,
  ADD COLUMN "mfa_challenge_version" INTEGER NOT NULL DEFAULT 0;
