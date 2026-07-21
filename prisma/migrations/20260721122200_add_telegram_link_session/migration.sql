-- CreateTable
CREATE TABLE "telegram_link_sessions" (
    "id" TEXT NOT NULL,
    "site_id" TEXT NOT NULL,
    "purpose" TEXT NOT NULL DEFAULT 'login',
    "start_token" TEXT NOT NULL,
    "chat_id" TEXT,
    "username" TEXT,
    "display_name" TEXT,
    "code_hash" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "linked_at" TIMESTAMP(3),
    "consumed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "telegram_link_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "telegram_link_sessions_start_token_key" ON "telegram_link_sessions"("start_token");

-- CreateIndex
CREATE INDEX "telegram_link_sessions_site_id_idx" ON "telegram_link_sessions"("site_id");

-- CreateIndex
CREATE INDEX "telegram_link_sessions_expires_at_idx" ON "telegram_link_sessions"("expires_at");

-- AddForeignKey
ALTER TABLE "telegram_link_sessions" ADD CONSTRAINT "telegram_link_sessions_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
