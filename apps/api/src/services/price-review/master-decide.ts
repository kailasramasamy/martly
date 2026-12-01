import { Prisma, type PrismaClient } from "../../../generated/prisma/client.js";
import type { PriceReviewBulkInput, PriceReviewDecideInput, PriceReviewReopenInput } from "@martly/shared/schemas";
import type { PriceReviewResult } from "@martly/shared/types";
import { NOW_UTC, utc } from "../listing-sql.js";
import { syncFollowers } from "../master-price.js";
import { MASTER_ROWS, MASTER_SOLD_CTE, SELLS_CTE, SHOWN_PRICE, masterScopeWhere } from "./master-scope.js";

const badRequest = (message: string) => Object.assign(new Error(message), { statusCode: 400 });

type Shown = { id: string; name: string; mrp: Prisma.Decimal | null; price: Prisma.Decimal | null };

async function shownPrices(prisma: PrismaClient, ids: string[]) {
  const rows = await prisma.$queryRaw<Shown[]>`
    WITH ${SELLS_CTE}, ${MASTER_SOLD_CTE}
    SELECT v.id, p.name || ' ' || v.name AS "name", v.mrp, ${SHOWN_PRICE} AS "price"
    FROM ${MASTER_ROWS} WHERE p.organization_id IS NULL AND v.id IN (${Prisma.join(ids)})`;
  return new Map(rows.map((r) => [r.id, r]));
}

/** Settle master sizes one by one; every store that follows the master price gets the new one */
export async function decideMasterPrices(prisma: PrismaClient, input: PriceReviewDecideInput, userId: string): Promise<PriceReviewResult> {
  if (input.items.some((i) => i.hide)) throw badRequest("The master catalog can't mark products not sold");
  const ids = input.items.map((i) => i.id);
  const shown = await shownPrices(prisma, ids);
  if (shown.size !== new Set(ids).size) throw badRequest("Some sizes aren't in the master catalog");
  const batch = new Date();
  const updates = input.items.map((item) => {
    const v = shown.get(item.id)!;
    const price = item.price ?? (v.price === null ? null : Number(v.price));
    const mrp = item.mrp ?? (v.mrp === null ? null : Number(v.mrp));
    if (price === null) throw badRequest(`${v.name}: type a selling price`);
    if (mrp !== null && price > mrp) throw badRequest(`${v.name}: price ₹${price} is above the MRP ₹${mrp}`);
    const changed = (item.price !== undefined && item.price !== Number(v.price)) || (item.mrp != null && item.mrp !== Number(v.mrp));
    return prisma.productVariant.update({
      where: { id: item.id },
      data: { sellingPrice: price, mrp, priceReviewOutcome: changed ? "CHANGED" : "KEPT", priceReviewedAt: batch, priceReviewedById: userId },
    });
  });
  await prisma.$transaction([...updates, syncFollowers(prisma, Prisma.sql`${Prisma.join(ids)}`)]);
  return { updated: input.items.length, batch: batch.toISOString() };
}

/** Settle a whole brand, aisle, department or picked set of master sizes at once */
export async function bulkDecideMaster(prisma: PrismaClient, input: PriceReviewBulkInput, userId: string): Promise<PriceReviewResult> {
  if (input.action === "hide") throw badRequest("The master catalog can't mark products not sold");
  const batch = new Date();
  // Keeping takes what stores usually charge as the master price, capped at the MRP; a % off MRP skips loose sizes
  const newPrice = input.action === "percentOffMrp"
    ? Prisma.sql`GREATEST(1, ROUND(v.mrp * ${100 - input.percent} / 100))`
    : Prisma.sql`CASE WHEN ${SHOWN_PRICE} IS NULL THEN NULL ELSE LEAST(${SHOWN_PRICE}, COALESCE(v.mrp, ${SHOWN_PRICE})) END`;
  const outcome = input.action === "percentOffMrp"
    ? Prisma.sql`(CASE WHEN v.selling_price = ${newPrice} THEN 'KEPT' ELSE 'CHANGED' END)::"PriceReviewOutcome"`
    : Prisma.sql`'KEPT'::"PriceReviewOutcome"`;
  // One transaction, so stores never keep charging old prices the master has already moved on from
  const [updated] = await prisma.$transaction([prisma.$executeRaw`
    WITH ${SELLS_CTE}, ${MASTER_SOLD_CTE}, picked AS (
      SELECT v.id, ${newPrice} AS price, ${outcome} AS outcome FROM ${MASTER_ROWS}
      WHERE ${masterScopeWhere(input.scope)} AND ${newPrice} IS NOT NULL)
    UPDATE product_variants v SET selling_price = picked.price, price_review_outcome = picked.outcome,
      price_reviewed_at = ${utc(batch)}, price_reviewed_by_id = ${userId}, updated_at = ${NOW_UTC}
    FROM picked WHERE picked.id = v.id`,
  syncFollowers(prisma, Prisma.sql`SELECT id FROM product_variants WHERE price_reviewed_at = ${utc(batch)} AND price_reviewed_by_id = ${userId}`)]);
  return { updated, batch: batch.toISOString() };
}

/** Put master sizes back in the queue (undo); prices stay as they are */
export function reopenMasterPrices(prisma: PrismaClient, input: PriceReviewReopenInput, userId: string) {
  const which = "batch" in input
    ? Prisma.sql`price_reviewed_at = ${utc(new Date(input.batch))} AND price_reviewed_by_id = ${userId}`
    : Prisma.sql`id IN (${Prisma.join(input.storeProductIds)}) AND price_reviewed_at IS NOT NULL`;
  return prisma.$executeRaw`
    UPDATE product_variants SET price_review_outcome = NULL, price_reviewed_at = NULL, price_reviewed_by_id = NULL, updated_at = ${NOW_UTC}
    WHERE ${which}`;
}
