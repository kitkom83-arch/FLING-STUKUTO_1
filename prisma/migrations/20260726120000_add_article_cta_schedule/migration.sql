-- News center CMS upgrade: per-article CTA button, cover badge, and scheduled publish.
-- Lets one admin config drive every member-facing news surface with deep-link / external
-- buttons and time-gated release (feed hides until publish_at is reached).

-- AlterTable: articles — cover badge label
ALTER TABLE "articles" ADD COLUMN     "badge" TEXT;

-- AlterTable: articles — CTA button (none | internal | external)
ALTER TABLE "articles" ADD COLUMN     "cta_type" TEXT NOT NULL DEFAULT 'none';
ALTER TABLE "articles" ADD COLUMN     "cta_label" TEXT;
ALTER TABLE "articles" ADD COLUMN     "cta_target" TEXT;
ALTER TABLE "articles" ADD COLUMN     "cta_url" TEXT;

-- AlterTable: articles — scheduled publish time (feed shows only when reached)
ALTER TABLE "articles" ADD COLUMN     "publish_at" TIMESTAMP(3);
