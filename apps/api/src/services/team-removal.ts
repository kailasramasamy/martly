import type { FastifyInstance } from "fastify";
import type { Prisma } from "../../generated/prisma/client.js";

type Db = FastifyInstance["prisma"];
type Tx = Prisma.TransactionClient;

const conflict = (message: string) => Object.assign(new Error(message), { statusCode: 409 });

/** Locks the user row, so two removals or deletions of one person can't interleave */
export async function lockUser(tx: Tx, userId: string) {
  await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
}

/** A rider with a trip not finished yet can't be removed: its orders would sit with a login nobody can use */
export async function assertNoActiveTrips(tx: Tx, riderId: string, organizationId?: string) {
  const active = await tx.deliveryTrip.count({
    where: { riderId, status: { in: ["PLANNED", "CREATED", "IN_PROGRESS"] }, ...(organizationId ? { organizationId } : {}) },
  });
  if (active > 0) throw conflict("This rider has trips that aren't finished. Reassign or finish them first.");
}

/**
 * Takes a member out of one organization: its store access, responsibilities and delivery rosters. What they have with
 * other organizations stays. Resolves to the stores they were taken off.
 */
export async function removeFromOrg(prisma: Db, userId: string, organizationId: string) {
  return prisma.$transaction(async (tx) => {
    await lockUser(tx, userId);
    await assertNoActiveTrips(tx, userId, organizationId);
    const store = { organizationId };
    const stores = await tx.userStore.findMany({ where: { userId, store }, select: { storeId: true } });
    await tx.userStore.deleteMany({ where: { userId, store } });
    await tx.memberPermission.deleteMany({ where: { userId, organizationId } });
    await tx.slotRider.deleteMany({ where: { riderId: userId, slot: { store } } });
    await tx.slotRiderOverride.deleteMany({ where: { riderId: userId, slot: { store } } });
    return stores.map((s) => s.storeId);
  });
}
