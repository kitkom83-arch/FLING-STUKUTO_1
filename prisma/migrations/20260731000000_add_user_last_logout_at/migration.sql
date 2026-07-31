-- Track member sign-out time so history can show an accurate logout timestamp.
ALTER TABLE "users" ADD COLUMN "lastLogoutAt" TIMESTAMP(3);
