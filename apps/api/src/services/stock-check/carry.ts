import { Prisma, type PrismaClient } from "../../../generated/prisma/client.js";
import type { StockCheckResult } from "@martly/shared/types";
import { LISTINGS, NOW_UTC, utc } from "../listing-sql.js";

/** Mark every listing matching `where` (over LISTINGS) carried or not, remembering what it was so undo can put it back */
export const carryUpdate = (prisma: PrismaClient, where: Prisma.Sql, carried: boolean, userId: string, batch: Date) =>
  prisma.$executeRaw`
    UPDATE store_products SET carried_before = carried, is_active_before = is_active, carried = ${carried}, is_active = ${carried},
      carry_checked_at = ${utc(batch)}, carry_checked_by_id = ${userId}, updated_at = ${NOW_UTC}
    WHERE id IN (SELECT sp.id FROM ${LISTINGS} WHERE ${where})`;

export async function setCarried(
  prisma: PrismaClient, where: Prisma.Sql, carried: boolean, userId: string, batch = new Date(),
): Promise<StockCheckResult> {
  const updated = await carryUpdate(prisma, where, carried, userId, batch);
  return { updated, batch: batch.toISOString() };
}

/**
 * Back to how each listing stood before its last check. Visibility switched by hand since the check (is_active no
 * longer matches carried) stays as it is. Checks saved before is_active_before existed fall back to carried_before,
 * then to how onboarding listed it.
 */
export function restoreCarried(prisma: PrismaClient, storeId: string, which: Prisma.Sql) {
  return prisma.$executeRaw`
    UPDATE store_products SET carried = carried_before,
      is_active = CASE WHEN is_active IS DISTINCT FROM carried THEN is_active ELSE COALESCE(is_active_before, carried_before, NOT suggested) END,
      carried_before = NULL, is_active_before = NULL,
      carry_checked_at = NULL, carry_checked_by_id = NULL, updated_at = ${NOW_UTC}
    WHERE store_id = ${storeId} AND ${which}`;
}

/** Undo one call: every listing it settled carries its batch time */
export const undoBatch = (prisma: PrismaClient, storeId: string, batch: string, userId: string) =>
  restoreCarried(prisma, storeId, Prisma.sql`carry_checked_at = ${utc(new Date(batch))} AND carry_checked_by_id = ${userId}`);
