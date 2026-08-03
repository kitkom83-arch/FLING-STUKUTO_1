-- Add auto-expire time to articles (broadcast messages).
-- Feed hides an article once expire_at has passed (see article.service listPublic).
ALTER TABLE "articles" ADD COLUMN "expire_at" TIMESTAMP(3);
