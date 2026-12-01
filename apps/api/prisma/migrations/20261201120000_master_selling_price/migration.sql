-- Master selling price on each size, with its own price review state
ALTER TABLE "product_variants" ADD COLUMN "selling_price" DECIMAL(10,2),
  ADD COLUMN "price_reviewed_at" TIMESTAMP(3),
  ADD COLUMN "price_reviewed_by_id" TEXT,
  ADD COLUMN "price_review_outcome" "PriceReviewOutcome";

ALTER TABLE "product_variants" ADD CONSTRAINT "product_variants_price_reviewed_by_id_fkey"
  FOREIGN KEY ("price_reviewed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Store listings follow the master selling price unless the store set its own
ALTER TABLE "store_products" ADD COLUMN "own_price" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX "store_products_variant_id_own_price_idx" ON "store_products"("variant_id", "own_price");
