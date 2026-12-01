import type { Prisma, PrismaClient } from "../../../generated/prisma/client.js";

export type FundedBy = "ORG" | "PLATFORM";

/** The organization (and store, when tied to an order) that pays for a support wallet adjustment */
export interface GoodwillPayer {
  organizationId: string;
  storeId: string | null;
  orderId: string | null;
}

const fail = (message: string) => Object.assign(new Error(message), { statusCode: 400 });

/**
 * Org staff always adjust at their organization's cost. A super admin's adjustment is Martly's goodwill unless
 * they charge it to the store that took the order. Null means Martly bears it and the ledger is untouched.
 * `storeIds` is set for staff limited to some stores: they adjust only at the cost of one of those stores.
 */
export async function goodwillPayer(
  prisma: PrismaClient,
  actor: { role: string; organizationId?: string; storeIds?: string[] },
  customerId: string,
  input: { orderId?: string; fundedBy?: FundedBy },
): Promise<GoodwillPayer | null> {
  const fundedBy: FundedBy = actor.role === "SUPER_ADMIN" ? input.fundedBy ?? "PLATFORM" : "ORG";
  if (fundedBy === "PLATFORM") return null;

  if (!input.orderId) {
    if (actor.role === "SUPER_ADMIN") throw fail("Pick the order to charge this to the store");
    // Staff of one store adjust at that store's cost; staff of several pick the order, which names the store
    if (actor.storeIds && actor.storeIds.length !== 1) throw fail("Pick the order this is for");
    return { organizationId: actor.organizationId!, storeId: actor.storeIds?.[0] ?? null, orderId: null };
  }
  const order = await prisma.order.findUnique({
    where: { id: input.orderId },
    select: { userId: true, storeId: true, store: { select: { organizationId: true } } },
  });
  if (!order || order.userId !== customerId) throw fail("That order isn't this customer's");
  const notYours = actor.storeIds ? !actor.storeIds.includes(order.storeId) : order.store.organizationId !== actor.organizationId;
  if (actor.role !== "SUPER_ADMIN" && notYours) throw fail("That order isn't from your stores");
  return { organizationId: order.store.organizationId, storeId: order.storeId, orderId: input.orderId };
}

/** Support credit an organization (or, given `storeIds`, those stores) gave a customer and hasn't taken back: the most its staff may debit */
export async function supportCreditLeft(tx: Prisma.TransactionClient, userId: string, organizationId: string, storeIds?: string[]): Promise<number> {
  const sums = await tx.walletTransaction.groupBy({
    by: ["type"],
    where: { userId, organizationId, reason: "SUPPORT", ...(storeIds ? { storeId: { in: storeIds } } : {}) },
    _sum: { amount: true },
  });
  const total = (type: string) => Number(sums.find((s) => s.type === type)?._sum.amount ?? 0);
  return Math.max(total("CREDIT") - total("DEBIT"), 0);
}
