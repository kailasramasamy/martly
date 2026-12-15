import type { AddStoreBarcodeInput } from "@martly/shared/schemas";
import type { PrismaClient } from "../../generated/prisma/client.js";

/** A barcode that would scan as two different products in one store, or is already on this one */
export class BarcodeConflictError extends Error {
  readonly statusCode = 409;
  constructor(message: string) {
    super(message);
    this.name = "BarcodeConflictError";
  }
}

const listingInclude = {
  product: { select: { id: true, name: true, hsnCode: true, gstPercent: true } },
  variant: { select: { id: true, name: true, barcode: true, mrp: true } },
} as const;

/**
 * What a counter scan means in one store: the store's own codes win, then the manufacturer barcode
 * of a variant this store lists. Null when the store doesn't sell anything with that code.
 */
export async function findStoreProductByBarcode(prisma: PrismaClient, storeId: string, code: string) {
  const own = await prisma.storeBarcode.findUnique({
    where: { storeId_code: { storeId, code } },
    include: { storeProduct: { include: listingInclude } },
  });
  if (own) return { source: "store" as const, kind: own.kind, storeProduct: own.storeProduct };
  const listed = await prisma.storeProduct.findFirst({ where: { storeId, variant: { barcode: code } }, include: listingInclude });
  return listed ? { source: "manufacturer" as const, kind: null, storeProduct: listed } : null;
}

/** Adds a store code after checking it can't be confused with another product at this store's counters. */
export async function addStoreBarcode(prisma: PrismaClient, storeId: string, input: AddStoreBarcodeInput) {
  const existing = await findStoreProductByBarcode(prisma, storeId, input.code);
  if (existing?.storeProduct.id === input.storeProductId) {
    throw new BarcodeConflictError("This product already scans with that barcode");
  }
  if (existing) {
    const { product, variant } = existing.storeProduct;
    throw new BarcodeConflictError(`That barcode already scans as ${product.name} ${variant.name}`);
  }
  return prisma.storeBarcode.create({ data: { storeId, storeProductId: input.storeProductId, code: input.code, kind: input.kind } });
}
