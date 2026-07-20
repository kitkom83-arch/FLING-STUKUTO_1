-- CreateTable
CREATE TABLE "shop_items" (
    "id" TEXT NOT NULL,
    "site_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "price_points" INTEGER NOT NULL,
    "reward_type" TEXT NOT NULL DEFAULT 'credit',
    "reward_value" DECIMAL(18,2) NOT NULL DEFAULT 0.00,
    "stock" INTEGER NOT NULL DEFAULT -1,
    "status" TEXT NOT NULL DEFAULT 'active',
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "shop_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shop_redemptions" (
    "id" TEXT NOT NULL,
    "site_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "shop_item_id" TEXT NOT NULL,
    "price_points" INTEGER NOT NULL,
    "reward_type" TEXT NOT NULL,
    "reward_value" DECIMAL(18,2) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'fulfilled',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shop_redemptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mystery_boxes" (
    "id" TEXT NOT NULL,
    "site_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "price_points" INTEGER NOT NULL,
    "prizes" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "mystery_boxes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "box_open_logs" (
    "id" TEXT NOT NULL,
    "site_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "box_id" TEXT NOT NULL,
    "price_points" INTEGER NOT NULL,
    "prize_label" TEXT NOT NULL,
    "reward_type" TEXT NOT NULL,
    "reward_value" DECIMAL(18,2) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "box_open_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "shop_items_site_id_idx" ON "shop_items"("site_id");

-- CreateIndex
CREATE INDEX "shop_redemptions_site_id_idx" ON "shop_redemptions"("site_id");

-- CreateIndex
CREATE INDEX "shop_redemptions_user_id_idx" ON "shop_redemptions"("user_id");

-- CreateIndex
CREATE INDEX "mystery_boxes_site_id_idx" ON "mystery_boxes"("site_id");

-- CreateIndex
CREATE INDEX "box_open_logs_site_id_idx" ON "box_open_logs"("site_id");

-- CreateIndex
CREATE INDEX "box_open_logs_user_id_idx" ON "box_open_logs"("user_id");

-- AddForeignKey
ALTER TABLE "shop_items" ADD CONSTRAINT "shop_items_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shop_redemptions" ADD CONSTRAINT "shop_redemptions_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shop_redemptions" ADD CONSTRAINT "shop_redemptions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shop_redemptions" ADD CONSTRAINT "shop_redemptions_shop_item_id_fkey" FOREIGN KEY ("shop_item_id") REFERENCES "shop_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mystery_boxes" ADD CONSTRAINT "mystery_boxes_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "box_open_logs" ADD CONSTRAINT "box_open_logs_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "box_open_logs" ADD CONSTRAINT "box_open_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "box_open_logs" ADD CONSTRAINT "box_open_logs_box_id_fkey" FOREIGN KEY ("box_id") REFERENCES "mystery_boxes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
