/**
 * Local test data for the counter POS until PSB's real catalogue is imported from their old POS.
 * - Gives a few PSB listings HSN/GST (none have it yet) so bills show correct tax
 * - Prints in-house barcodes 2000000000015…84 (the POS's sample codes) on loose staples and produce
 * - Adds two PSB-only products, as their old POS will have items Martly's catalogue lacks
 * HSN/GST values are test values: PSB's data and their CA decide the real ones.
 * Run: cd apps/api && pnpm seed:pos-samples   (refuses any database that isn't on localhost; safe to re-run)
 */
import "dotenv/config";
import { ean13 } from "@martly/shared/barcodes";
import { PrismaClient } from "../generated/prisma/index.js";

const prisma = new PrismaClient();

const STORE_NAME = "PSB Store";

/** [product, variant, in-house code body (12 digits) or null for its manufacturer barcode, HSN, GST %] */
const LISTINGS: [string, string, string | null, string, number][] = [
  ["Ponni Boiled Rice", "1kg", "200000000001", "1006", 0],
  ["Sona Masoori Boiled Rice", "5kg", "200000000002", "1006", 0],
  ["Moong Dal (Yellow)", "1kg", "200000000003", "0713", 0],
  ["Chana Dal", "1kg", "200000000004", "0713", 0],
  ["Onion (Big)", "1kg", "200000000005", "0703", 0],
  ["Potato", "1kg", "200000000006", "0701", 0],
  ["Tata Salt Vacuum Evaporated Iodised Salt", "1kg", null, "2501", 0],
  ["Amul Fresh Paneer Block", "200g", null, "0406", 5],
  ["Nestle Milkmaid Sweetened Condensed Milk", "200g", null, "0402", 5],
  ["Kissan Fresh Tomato Ketchup Pouch", "85g", null, "2103", 5],
];

/** [name, variant, in-house code body, HSN, GST %, price ₹, MRP ₹] */
const PSB_ONLY: [string, string, string, string, number, number, number][] = [
  ["PSB Sambar Powder", "200g", "200000000007", "0910", 5, 58, 60],
  ["PSB Cold Pressed Groundnut Oil", "1L", "200000000008", "1508", 5, 240, 250],
];

function assertLocalDatabase(): void {
  const host = new URL(process.env.DATABASE_URL ?? "").hostname;
  if (host !== "localhost" && host !== "127.0.0.1") throw new Error(`Refusing to seed POS samples on ${host}: local databases only`);
}

async function findStore() {
  const store = await prisma.store.findFirst({ where: { name: STORE_NAME }, select: { id: true, organizationId: true } });
  if (!store) throw new Error(`No store named "${STORE_NAME}" in this database`);
  return store;
}

async function setTaxIfMissing(productId: string, hsnCode: string, gstPercent: number): Promise<void> {
  await prisma.product.updateMany({ where: { id: productId, hsnCode: null }, data: { hsnCode } });
  await prisma.product.updateMany({ where: { id: productId, gstPercent: null }, data: { gstPercent } });
}

async function upsertInHouseCode(storeId: string, storeProductId: string, body: string): Promise<string> {
  const code = ean13(body);
  await prisma.storeBarcode.upsert({
    where: { storeId_code: { storeId, code } },
    create: { storeId, storeProductId, code, kind: "IN_HOUSE" },
    update: { storeProductId, kind: "IN_HOUSE" },
  });
  return code;
}

async function seedListings(storeId: string): Promise<string[]> {
  const rows: string[] = [];
  for (const [name, variantName, body, hsn, gst] of LISTINGS) {
    const listing = await prisma.storeProduct.findFirst({
      where: { storeId, product: { name }, variant: { name: variantName } },
      select: { id: true, productId: true, variant: { select: { barcode: true } } },
    });
    if (!listing) throw new Error(`${STORE_NAME} doesn't list ${name} ${variantName}`);
    await setTaxIfMissing(listing.productId, hsn, gst);
    const code = body ? await upsertInHouseCode(storeId, listing.id, body) : listing.variant.barcode;
    rows.push(`${code ?? "(no barcode)"}  ${body ? "in-house    " : "manufacturer"}  ${name} ${variantName}`);
  }
  return rows;
}

async function seedPsbOnly(store: { id: string; organizationId: string }): Promise<string[]> {
  const rows: string[] = [];
  for (const [name, variantName, body, hsnCode, gstPercent, price, mrp] of PSB_ONLY) {
    const product =
      (await prisma.product.findFirst({ where: { name, organizationId: store.organizationId } })) ??
      (await prisma.product.create({ data: { name, hsnCode, gstPercent, organizationId: store.organizationId } }));
    const variant =
      (await prisma.productVariant.findFirst({ where: { productId: product.id, name: variantName } })) ??
      (await prisma.productVariant.create({ data: { productId: product.id, name: variantName, mrp, sellingPrice: price } }));
    const listing = await prisma.storeProduct.upsert({
      where: { storeId_variantId: { storeId: store.id, variantId: variant.id } },
      create: { storeId: store.id, productId: product.id, variantId: variant.id, price, mrp, stock: 40 },
      update: {},
    });
    rows.push(`${await upsertInHouseCode(store.id, listing.id, body)}  in-house      ${name} ${variantName} (PSB only)`);
  }
  return rows;
}

async function main() {
  assertLocalDatabase();
  const store = await findStore();
  const rows = [...(await seedListings(store.id)), ...(await seedPsbOnly(store))];
  console.log(`POS sample barcodes for ${STORE_NAME}:\n${rows.join("\n")}`);
}

main().finally(() => prisma.$disconnect());
