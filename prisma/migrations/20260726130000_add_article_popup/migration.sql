-- Entry/login promo popup: flag an article to auto-surface as a popup on the
-- member site (shown once per day per browser, dismissible).

-- AlterTable: articles — show as entry/login popup
ALTER TABLE "articles" ADD COLUMN     "popup" BOOLEAN NOT NULL DEFAULT false;
