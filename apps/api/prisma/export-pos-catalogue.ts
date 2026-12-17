/**
 * Writes a store's listings to a file the counter POS can load, until products sync down from Martly.
 * Run: cd apps/api && pnpm export:pos-catalogue "PSB Store" <file.json>   (localhost databases only; reads, never writes)
 */
import "dotenv/config";
import { writeFileSync } from "node:fs";
import { PrismaClient } from "../generated/prisma/index.js";

const prisma = new PrismaClient();

function assertLocalDatabase(): void {
  const host = new URL(process.env.DATABASE_URL ?? "").hostname;
  if (host !== "localhost" && host !== "127.0.0.1") throw new Error(`Refusing to export from ${host}: local databases only`);
}

const loadListings = (storeId: string) =>
  prisma.storeProduct.findMany({
    where: { storeId },
    select: {
      id: true, price: true, mrp: true, carried: true,
      variant: { select: { name: true, barcode: true, imageUrl: true, mrp: true } },
      product: {
        select: {
          name: true, translations: true, hsnCode: true, gstPercent: true, imageUrl: true, foodType: true,
          brand: { select: { name: true } },
          subcategory: { select: { name: true, category: { select: { name: true } } } },
        },
      },
    },
    orderBy: { id: "asc" },
  });

type Listing = Awaited<ReturnType<typeof loadListings>>[number];

function tamilName(translations: unknown): string | null {
  const ta = (translations as { ta?: { name?: string } } | null)?.ta;
  return ta?.name ?? null;
}

function toItem({ id, price, mrp: storeMrp, carried, variant, product }: Listing, inHouse: Map<string, string>) {
  const nameTa = tamilName(product.translations);
  const mrp = storeMrp ?? variant.mrp;
  return {
    id,
    barcode: variant.barcode || inHouse.get(id) || null,
    name: `${product.name} ${variant.name}`,
    nameTa: nameTa && `${nameTa} ${variant.name}`,
    hsn: product.hsnCode,
    gstRate: product.gstPercent === null ? null : Number(product.gstPercent),
    pricePaise: Math.round(Number(price) * 100),
    mrpPaise: mrp === null ? null : Math.round(Number(mrp) * 100),
    imageUrl: variant.imageUrl ?? product.imageUrl,
    category: product.subcategory?.category.name ?? null,
    subcategory: product.subcategory?.name ?? null,
    brand: product.brand?.name ?? null,
    food: product.foodType,
    stocked: carried === true,
  };
}

async function main() {
  assertLocalDatabase();
  const [storeName, file] = process.argv.slice(2);
  if (!storeName || !file) throw new Error('Usage: pnpm export:pos-catalogue "Store name" <file.json>');
  const store = await prisma.store.findFirst({ where: { name: storeName }, select: { id: true } });
  if (!store) throw new Error(`No store named "${storeName}" in this database`);
  const codes = await prisma.storeBarcode.findMany({ where: { storeId: store.id }, select: { storeProductId: true, code: true } });
  const inHouse = new Map(codes.map((c) => [c.storeProductId, c.code]));
  const items = (await loadListings(store.id)).map((listing) => toItem(listing, inHouse));
  writeFileSync(file, JSON.stringify(items));
  // the counter keeps one barcode per item for now
  const kept = new Set(items.map((i) => i.barcode));
  const left = codes.filter((c) => !kept.has(c.code)).map((c) => c.code);
  if (left.length > 0) console.warn(`Won't scan at the counter (the item has another barcode): ${left.join(", ")}`);
  console.log(`${items.length} items from ${storeName} written to ${file}`);
}

main().finally(() => prisma.$disconnect());
