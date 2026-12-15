import { test } from "node:test";
import assert from "node:assert/strict";
import { addStoreBarcodeSchema, barcodeCodeSchema } from "@martly/shared/schemas";
import type { PrismaClient } from "../../generated/prisma/client.js";
import { addStoreBarcode, BarcodeConflictError, findStoreProductByBarcode } from "./barcodes.js";

const listing = (id: string, name: string) => ({ id, product: { name }, variant: { name: "1kg" } });

/** Minimal stand-in: store codes and manufacturer codes keyed by barcode, for one store */
function fakePrisma(storeCodes: Record<string, string>, manufacturer: Record<string, string>) {
  const created: unknown[] = [];
  const prisma = {
    storeBarcode: {
      findUnique: async ({ where }: { where: { storeId_code: { code: string } } }) => {
        const id = storeCodes[where.storeId_code.code];
        return id ? { kind: "IN_HOUSE", storeProduct: listing(id, `store-${id}`) } : null;
      },
      create: async ({ data }: { data: unknown }) => (created.push(data), data),
    },
    storeProduct: {
      findFirst: async ({ where }: { where: { variant: { barcode: string } } }) => {
        const id = manufacturer[where.variant.barcode];
        return id ? listing(id, `mfr-${id}`) : null;
      },
    },
  };
  return { prisma: prisma as unknown as PrismaClient, created };
}

test("a store's own code wins over a manufacturer barcode", async () => {
  const { prisma } = fakePrisma({ "123456": "a" }, { "123456": "b" });
  const match = await findStoreProductByBarcode(prisma, "s1", "123456");
  assert.equal(match?.source, "store");
  assert.equal(match?.storeProduct.id, "a");
});

test("falls back to the manufacturer barcode, then to nothing", async () => {
  const { prisma } = fakePrisma({}, { "8901262252607": "paneer" });
  assert.equal((await findStoreProductByBarcode(prisma, "s1", "8901262252607"))?.source, "manufacturer");
  assert.equal(await findStoreProductByBarcode(prisma, "s1", "2999999999991"), null);
});

test("refuses a code that already scans as another product, naming it", async () => {
  const { prisma, created } = fakePrisma({}, { "8901262252607": "paneer" });
  const input = { storeProductId: "salt", code: "8901262252607", kind: "ALTERNATE" as const };
  await assert.rejects(addStoreBarcode(prisma, "s1", input), (err: unknown) => {
    assert.ok(err instanceof BarcodeConflictError);
    assert.equal(err.statusCode, 409);
    assert.match(err.message, /mfr-paneer/);
    return true;
  });
  assert.equal(created.length, 0);
});

test("refuses a code the product already has, and adds a free one", async () => {
  const { prisma, created } = fakePrisma({ "2000000000015": "rice" }, {});
  await assert.rejects(addStoreBarcode(prisma, "s1", { storeProductId: "rice", code: "2000000000015", kind: "IN_HOUSE" }), /already scans with/);
  await addStoreBarcode(prisma, "s1", { storeProductId: "rice", code: "2000000000022", kind: "IN_HOUSE" });
  assert.deepEqual(created, [{ storeId: "s1", storeProductId: "rice", code: "2000000000022", kind: "IN_HOUSE" }]);
});

test("barcode input: EAN-13 check digit enforced, store labels allowed, spaces trimmed", () => {
  assert.equal(barcodeCodeSchema.parse(" 8901262252607 "), "8901262252607");
  assert.equal(barcodeCodeSchema.safeParse("8901262252608").success, false);
  assert.equal(barcodeCodeSchema.parse("PSB-SAMBAR-200"), "PSB-SAMBAR-200");
  assert.equal(barcodeCodeSchema.safeParse("12").success, false);
  assert.equal(addStoreBarcodeSchema.safeParse({ storeProductId: "x", code: "2000000000015", kind: "IN_HOUSE" }).success, false);
});
