-- Stock-check undo restores is_active as it was, not a guess from carried
ALTER TABLE "store_products" ADD COLUMN "is_active_before" BOOLEAN;

-- A recount keeps the shelf stock seen when it was entered, apart from the first count's
ALTER TABLE "stock_count_lines" ADD COLUMN "recount_system_qty" INTEGER;

-- One open count per aisle: two counts of the same shelf would each apply its difference
CREATE UNIQUE INDEX "stock_counts_one_open_per_aisle" ON "stock_counts" ("store_id", "subcategory_id")
  WHERE "status" IN ('DRAFT', 'SUBMITTED', 'RECOUNT');
