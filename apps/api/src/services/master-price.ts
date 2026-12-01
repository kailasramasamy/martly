import { Prisma, type PrismaClient } from "../../generated/prisma/client.js";
import { NOW_UTC } from "./listing-sql.js";

type Db = PrismaClient | Prisma.TransactionClient;
type Money = Prisma.Decimal | number | null | undefined;

const amount = (m: Money) => (m === null || m === undefined ? null : Number(m));

/** Each size's master selling price, for the sizes that have one */
export async function masterPrices(db: Db, variantIds: string[]): Promise<Map<string, number>> {
  if (variantIds.length === 0) return new Map();
  const rows = await db.productVariant.findMany({
    where: { id: { in: variantIds }, sellingPrice: { not: null } },
    select: { id: true, sellingPrice: true },
  });
  return new Map(rows.map((r) => [r.id, Number(r.sellingPrice)]));
}

/**
 * A price a person typed for a store: it is the store's own unless it matches what following the master price would
 * charge there, which is the master price capped by the store's own MRP (as syncFollowers sets it).
 */
export function setByHand(price: number, master: Money, storeMrp?: Money) {
  const m = amount(master);
  const cap = amount(storeMrp);
  const followed = m === null ? null : cap === null ? m : Math.min(m, cap);
  return { price, ownPrice: followed === null || followed !== price };
}

/** A price the system picked for a new listing: the master price when there is one, so the listing follows it */
export function startingPrice(fallback: number, master: Money) {
  return { price: amount(master) ?? fallback, ownPrice: false };
}

/**
 * Brings every listing that follows the master price in line with it, for the given sizes, or only the given listings.
 * A store's own lower MRP still caps the price, so a follower never charges above what its packs say.
 */
export function syncFollowers(db: Db, variantIds: Prisma.Sql, storeProductIds?: string[]) {
  const target = Prisma.sql`LEAST(v.selling_price, COALESCE(sp.mrp, v.selling_price))`;
  const only = storeProductIds ? Prisma.sql`AND sp.id IN (${Prisma.join(storeProductIds)})` : Prisma.empty;
  return db.$executeRaw`
    UPDATE store_products sp SET price = ${target}, updated_at = ${NOW_UTC}
    FROM product_variants v
    WHERE v.id = sp.variant_id AND v.selling_price IS NOT NULL AND NOT sp.own_price
      AND sp.price <> ${target} AND v.id IN (${variantIds}) ${only}`;
}

/** Puts listings back on the master price: they follow it from now on */
export async function useMasterPrice(db: Db, storeProductIds: string[]) {
  if (storeProductIds.length === 0) return 0;
  const { count } = await db.storeProduct.updateMany({ where: { id: { in: storeProductIds } }, data: { ownPrice: false } });
  await syncFollowers(db, Prisma.sql`SELECT variant_id FROM store_products WHERE id IN (${Prisma.join(storeProductIds)})`, storeProductIds);
  return count;
}
