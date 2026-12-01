-- The monthly list an order was placed from, so the list counts as ordered only once the order is confirmed (paid online, cash on delivery, or fully covered)
ALTER TABLE "orders" ADD COLUMN "monthly_list_id" TEXT;
ALTER TABLE "orders" ADD CONSTRAINT "orders_monthly_list_id_fkey" FOREIGN KEY ("monthly_list_id") REFERENCES "monthly_lists"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "orders_monthly_list_id_idx" ON "orders"("monthly_list_id");
