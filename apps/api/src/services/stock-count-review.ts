import { Prisma, type PrismaClient } from "../../generated/prisma/client.js";
import type { StockCountStatus } from "@martly/shared/constants";
import { applyMovement } from "./stock-ledger.js";
import { inLockOrder, lockStoreProducts } from "./stock.js";

type Tx = Prisma.TransactionClient;

export class CountReviewError extends Error {}

/** A step that touches every line of an aisle: a large one takes longer than Prisma's 5s default */
const WHOLE_AISLE = { timeout: 30_000 };

const conflict = (message: string) => Object.assign(new Error(message), { statusCode: 409 });

/** Locks the count for this transaction and refuses the step unless it is in one of `allowed` states */
async function lockCount(tx: Tx, countId: string, allowed: StockCountStatus[], refusal: string) {
  const [row] = await tx.$queryRaw<{ status: StockCountStatus }[]>`SELECT status FROM stock_counts WHERE id = ${countId} FOR UPDATE`;
  if (!row || !allowed.includes(row.status)) throw conflict(refusal);
  return row.status;
}

/**
 * What the shelf should hold: stock less units packed for orders not delivered yet. Those are off the shelf but stay
 * in stock until delivery deducts them, so counting against raw stock would write them off twice. Not clamped at 0:
 * a shortfall below the packed units has to come through as a difference. A product being picked can't be counted:
 * its units may or may not have left the shelf yet. The rows are locked first so stock and packed units agree.
 */
async function shelfStock(tx: Tx, storeProductIds: string[]) {
  await lockStoreProducts(tx, storeProductIds);
  const ids = { in: storeProductIds };
  const [listings, picking, packed] = await Promise.all([
    tx.storeProduct.findMany({ where: { id: ids }, select: { id: true, stock: true } }),
    tx.storeProduct.findMany({ where: { id: ids, orderItems: { some: { order: { status: "PREPARING" } } } }, select: { product: { select: { name: true } }, variant: { select: { name: true } } } }),
    tx.orderItem.groupBy({ by: ["storeProductId"], where: { storeProductId: ids, order: { status: { in: ["READY", "OUT_FOR_DELIVERY"] } } }, _sum: { quantity: true } }),
  ]);
  if (picking.length) {
    const names = picking.map((p) => `${p.product.name} ${p.variant.name}`).join(", ");
    throw new CountReviewError(`On an order still being packed: ${names}. Leave ${picking.length === 1 ? "it" : "them"} blank and count once the order is packed.`);
  }
  const packedBy = new Map(packed.map((p) => [p.storeProductId, p._sum.quantity ?? 0]));
  return new Map(listings.map((l) => [l.id, l.stock - (packedBy.get(l.id) ?? 0)]));
}

interface ApplyLine { id: string; storeProductId: string; countedQty: number; systemQty: number | null }

/**
 * Applies each line's difference (counted less the shelf stock it was counted against) as a COUNT movement. An aisle
 * has one open count at a time, so no other count's correction of these products can land in between.
 */
async function applyLines(tx: Tx, countId: string, lines: ApplyLine[], userId: string, note?: string) {
  for (const line of inLockOrder(lines)) {
    const difference = line.systemQty === null ? 0 : line.countedQty - line.systemQty;
    if (difference !== 0) {
      await applyMovement(tx, { storeProductId: line.storeProductId, quantity: difference, type: "COUNT", stockCountId: countId, userId, note });
    }
  }
  await tx.stockCountLine.updateMany({ where: { id: { in: lines.map((l) => l.id) } }, data: { appliedAt: new Date() } });
}

type CountedLine = { storeProductId: string; countedQty: number };

/**
 * Saves counted lines with the shelf stock at that moment; a recount keeps both apart from the first count's. A line
 * resent unchanged keeps its snapshot, so stock received after it was counted isn't written off.
 */
export async function saveLines(prisma: PrismaClient, countId: string, lines: CountedLine[]) {
  await prisma.$transaction(async (tx) => {
    const status = await lockCount(tx, countId, ["DRAFT", "RECOUNT"], "This count has already been submitted");
    const recount = status === "RECOUNT";
    const saved = await tx.stockCountLine.findMany({ where: { stockCountId: countId, storeProductId: { in: lines.map((l) => l.storeProductId) } } });
    const savedBy = new Map(saved.map((l) => [l.storeProductId, l]));
    if (recount && lines.some((l) => !savedBy.get(l.storeProductId)?.recountRequested)) {
      throw new CountReviewError("Only the products sent for recount can be counted again");
    }
    const changed = lines.filter((l) => {
      const line = savedBy.get(l.storeProductId);
      return (recount ? line?.recountQty : line?.countedQty) !== l.countedQty;
    });
    if (changed.length === 0) return;
    const shelf = await shelfStock(tx, changed.map((l) => l.storeProductId));
    for (const l of changed) {
      const where = { stockCountId_storeProductId: { stockCountId: countId, storeProductId: l.storeProductId } };
      const systemQty = shelf.get(l.storeProductId)!;
      if (recount) await tx.stockCountLine.update({ where, data: { recountQty: l.countedQty, recountSystemQty: systemQty } });
      else await tx.stockCountLine.upsert({ where, create: { stockCountId: countId, ...l, systemQty }, update: { countedQty: l.countedQty, systemQty } });
    }
  }, WHOLE_AISLE);
}

/** Moves the counted (or recounted) lines into review and logs them in the line history */
async function submitLines(tx: Tx, countId: string, userId: string) {
  const status = await lockCount(tx, countId, ["DRAFT", "RECOUNT"], "This count has already been submitted");
  const recount = status === "RECOUNT";
  const lines = await tx.stockCountLine.findMany({ where: { stockCountId: countId, ...(recount ? { recountRequested: true } : {}) } });
  if (lines.length === 0) throw new CountReviewError("Count at least one product before submitting");
  if (recount && lines.some((l) => l.recountQty === null)) throw new CountReviewError("Recount every requested product before submitting");
  for (const l of lines) {
    const qty = recount ? l.recountQty! : l.countedQty;
    // A recount's own snapshot replaces the first count's
    const snapshot = recount ? { systemQty: l.recountSystemQty } : {};
    await tx.stockCountLine.update({
      where: { id: l.id },
      data: { countedQty: qty, ...snapshot, recountQty: null, recountSystemQty: null, recountRequested: false },
    });
    await tx.stockCountLineRevision.create({ data: { lineId: l.id, kind: recount ? "RECOUNT" : "COUNT", qty, userId } });
  }
  await tx.stockCount.update({ where: { id: countId }, data: { status: "SUBMITTED", submittedAt: new Date() } });
}

/**
 * Submits a count, or the recount of its flagged lines; a recount must cover every flagged line. A counter who may
 * approve approves in the same step, so nobody can act on the count in between.
 */
export async function submitCount(prisma: PrismaClient, countId: string, userId: string, approve: boolean) {
  await prisma.$transaction(async (tx) => {
    await submitLines(tx, countId, userId);
    if (approve) await approveIn(tx, countId, userId, undefined);
  }, WHOLE_AISLE);
}

/** Applies every line not already applied when its recount was requested, and marks the count approved */
async function approveIn(tx: Tx, countId: string, reviewerId: string, note: string | undefined) {
  await lockCount(tx, countId, ["SUBMITTED"], "Only submitted counts can be approved");
  const lines = await tx.stockCountLine.findMany({ where: { stockCountId: countId, appliedAt: null } });
  await applyLines(tx, countId, lines, reviewerId, note);
  await tx.stockCount.update({
    where: { id: countId },
    data: { status: "APPROVED", reviewedById: reviewerId, reviewedAt: new Date(), reviewNote: note },
  });
}

/** Approves a submitted count */
export async function approveCount(prisma: PrismaClient, countId: string, reviewerId: string, note: string | undefined) {
  await prisma.$transaction((tx) => approveIn(tx, countId, reviewerId, note), WHOLE_AISLE);
}

/** Rejects a submitted count, unless part of it is already applied to stock: rejecting then would hide those changes */
export async function rejectCount(prisma: PrismaClient, countId: string, reviewerId: string, note: string | undefined) {
  await prisma.$transaction(async (tx) => {
    await lockCount(tx, countId, ["SUBMITTED"], "Only submitted counts can be rejected");
    const applied = await tx.stockCountLine.count({ where: { stockCountId: countId, appliedAt: { not: null } } });
    if (applied > 0) throw new CountReviewError("Part of this count is already applied to stock. Approve it, then adjust stock by hand for any line that's wrong.");
    await tx.stockCount.update({
      where: { id: countId },
      data: { status: "REJECTED", reviewedById: reviewerId, reviewedAt: new Date(), reviewNote: note },
    });
  });
}

interface RecountRequest { storeProductIds: string[]; note?: string; approveRest: boolean }

/** Sends chosen lines back to the counter (blind); optionally applies the rest to stock now */
export async function requestRecount(prisma: PrismaClient, countId: string, req: RecountRequest, reviewerId: string) {
  await prisma.$transaction(async (tx) => {
    await lockCount(tx, countId, ["SUBMITTED"], "Only submitted counts can be sent for recount");
    const lines = await tx.stockCountLine.findMany({ where: { stockCountId: countId } });
    const wanted = new Set(req.storeProductIds);
    const flagged = lines.filter((l) => wanted.has(l.storeProductId));
    if (flagged.length !== wanted.size) throw new CountReviewError("Only counted products can be sent for recount");
    if (flagged.some((l) => l.appliedAt)) throw new CountReviewError("Some of these products are already applied to stock");

    await tx.stockCountLine.updateMany({ where: { id: { in: flagged.map((l) => l.id) } }, data: { recountRequested: true, recountQty: null, recountSystemQty: null } });
    if (req.approveRest) {
      await applyLines(tx, countId, lines.filter((l) => !wanted.has(l.storeProductId) && !l.appliedAt), reviewerId, req.note);
    }
    await tx.stockCount.update({
      where: { id: countId },
      data: { status: "RECOUNT", reviewedById: reviewerId, reviewedAt: new Date(), reviewNote: req.note ?? null },
    });
  }, WHOLE_AISLE);
}

/** Approver overrides one line's quantity; the counter's figure stays in the line history */
export async function correctLine(prisma: PrismaClient, countId: string, storeProductId: string, qty: number, reason: string, reviewerId: string) {
  await prisma.$transaction(async (tx) => {
    await lockCount(tx, countId, ["SUBMITTED"], "Only submitted counts can be corrected");
    const line = await tx.stockCountLine.findUnique({ where: { stockCountId_storeProductId: { stockCountId: countId, storeProductId } } });
    if (!line) throw new CountReviewError("This product wasn't counted");
    if (line.appliedAt) throw new CountReviewError("This product is already applied to stock");
    await tx.stockCountLine.update({ where: { id: line.id }, data: { countedQty: qty } });
    await tx.stockCountLineRevision.create({ data: { lineId: line.id, kind: "CORRECTION", qty, reason, userId: reviewerId } });
  });
}

type NewCount = { storeId: string; subcategoryId: string; note?: string; organizationId: string; createdById: string };

/** Starts a count of an aisle; one already open there (draft, in review or recount) has to be finished first */
export async function startCount(prisma: PrismaClient, data: NewCount) {
  try {
    return await prisma.stockCount.create({ data });
  } catch (err) {
    if (!(err instanceof Prisma.PrismaClientKnownRequestError) || err.code !== "P2002") throw err;
    throw conflict("This aisle already has a count open. Finish or discard that one first.");
  }
}

/** Discards a count nobody has submitted yet */
export async function discardCount(prisma: PrismaClient, countId: string) {
  const { count } = await prisma.stockCount.deleteMany({ where: { id: countId, status: "DRAFT" } });
  if (count === 0) throw conflict("Only unsubmitted counts can be discarded");
}
