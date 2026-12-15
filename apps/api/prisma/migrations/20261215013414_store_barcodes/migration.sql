-- CreateEnum
CREATE TYPE "StoreBarcodeKind" AS ENUM ('IN_HOUSE', 'ALTERNATE');

-- CreateTable
CREATE TABLE "store_barcodes" (
    "id" TEXT NOT NULL,
    "store_id" TEXT NOT NULL,
    "store_product_id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "kind" "StoreBarcodeKind" NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "store_barcodes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "store_barcodes_store_product_id_idx" ON "store_barcodes"("store_product_id");

-- CreateIndex
CREATE UNIQUE INDEX "store_barcodes_store_id_code_key" ON "store_barcodes"("store_id", "code");

-- AddForeignKey
ALTER TABLE "store_barcodes" ADD CONSTRAINT "store_barcodes_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_barcodes" ADD CONSTRAINT "store_barcodes_store_product_id_fkey" FOREIGN KEY ("store_product_id") REFERENCES "store_products"("id") ON DELETE CASCADE ON UPDATE CASCADE;
