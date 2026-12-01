import type { Prisma } from "../../generated/prisma/client.js";
import { applyMovement } from "./stock-ledger.js";

interface StockItem {
  storeProductId: string;
  quantity: number;
}

/** Items in store-product id order: every stock writer locks rows in this order, so two of them can't deadlock */
export const inLockOrder = <T extends { storeProductId: string }>(items: T[]) =>
  [...items].sort((a, b) => (a.storeProductId < b.storeProductId ? -1 : a.storeProductId > b.storeProductId ? 1 : 0));

/** Locks store product rows up front, in id order (byte order, as inLockOrder sorts), for a write that then touches them in another order */
export async function lockStoreProducts(tx: Prisma.TransactionClient, ids: string[]) {
  await tx.$queryRaw`SELECT id FROM store_products WHERE id = ANY(${[...new Set(ids)]}::text[]) ORDER BY id COLLATE "C" FOR UPDATE`;
}

/**
 * Release reserved stock (e.g. on order cancellation).
 */
export async function releaseStock(tx: Prisma.TransactionClient, items: StockItem[]) {
  for (const item of inLockOrder(items)) {
    await tx.$executeRaw`
      UPDATE store_products
      SET reserved_stock = GREATEST(reserved_stock - ${item.quantity}, 0)
      WHERE id = ${item.storeProductId}
    `;
  }
}

/**
 * Deduct stock on order delivery: records a SALE movement per item and releases the reservation.
 * Call inside the transaction that marks the order delivered.
 */
export async function deductStock(tx: Prisma.TransactionClient, items: StockItem[], ctx: { orderId: string; userId?: string }) {
  for (const item of inLockOrder(items)) {
    await applyMovement(tx, { storeProductId: item.storeProductId, quantity: -item.quantity, type: "SALE", orderId: ctx.orderId, userId: ctx.userId });
    await tx.$executeRaw`
      UPDATE store_products
      SET reserved_stock = GREATEST(reserved_stock - ${item.quantity}, 0)
      WHERE id = ${item.storeProductId}
    `;
  }
}
