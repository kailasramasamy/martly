import type { Prisma, PrismaClient } from "../../../generated/prisma/client.js";
import type { StoreSize } from "@martly/shared/constants";
import type { ApplyCatalogInput, CatalogRules } from "@martly/shared/schemas";
import type { ApplyCatalogResult, UnpricedItem } from "@martly/shared/types";
import { suggestPrices } from "../loose-staples.js";
import { recordOpeningStock } from "../stock-ledger.js";
import { proposeCatalog, proposedVariants } from "./catalog-proposal.js";
import { masterPrices, startingPrice } from "../master-price.js";

const CHUNK = 2000;

/** Proposed sizes with no MRP and no listing yet: loose staples the owner prices by hand */
export async function unpricedProposal(
  prisma: PrismaClient, store: { id: string; state: string | null; size: StoreSize }, rules: CatalogRules,
): Promise<UnpricedItem[]> {
  const { picks, taxonomy } = await proposeCatalog(prisma, store, rules);
  const listed = new Set((await prisma.storeProduct.findMany({ where: { storeId: store.id }, select: { variantId: true } })).map((r) => r.variantId));
  const aisleName = new Map(taxonomy.map((t) => [t.subcategory_id, t.subcategory]));
  return [...picks.entries()].filter(([, p]) => p.included).flatMap(([subcategoryId, p]) => p.picked.flatMap((c) =>
    c.variants.filter((v) => v.mrp === null && !listed.has(v.id)).map((v) => ({
      variantId: v.id, productName: c.name, variantName: v.name, aisle: aisleName.get(subcategoryId) ?? "",
    }))));
}

const sellingPrice = (mrp: number, discountPct: number) => Math.max(1, Math.round(mrp * (1 - discountPct / 100)));

type NewListing = { storeId: string; productId: string; variantId: string; price: number; ownPrice?: boolean; stock: number; isActive: boolean; suggested: boolean };
type Tx = Prisma.TransactionClient;

/** Lists new sizes with opening stock; one already listed (a concurrent apply got there first) is left as it is */
async function createListings(tx: Tx, rows: NewListing[], userId: string) {
  let count = 0;
  for (let i = 0; i < rows.length; i += CHUNK) {
    const created = await tx.storeProduct.createManyAndReturn({ data: rows.slice(i, i + CHUNK), skipDuplicates: true, select: { id: true, storeId: true, stock: true } });
    await recordOpeningStock(tx, created, userId);
    count += created.length;
  }
  return count;
}

/**
 * Makes the store's listings match the proposal: sizes it no longer proposes go (unless confirmed carried), new ones with an MRP are listed at the
 * pricing rule with opening stock, and listings already there keep their price and stock (so hand-set prices survive).
 * Loose sizes (no MRP) are listed next at their suggested price, worked out once the branded packs set the aisle's rate;
 * only those with nothing to go on wait for a hand-entered price.
 */
export async function applyCatalog(
  prisma: PrismaClient,
  store: { id: string; state: string | null; size: StoreSize },
  input: ApplyCatalogInput,
  userId: string,
): Promise<ApplyCatalogResult> {
  const { picks } = await proposeCatalog(prisma, store, input);
  const proposed = proposedVariants(picks);
  const wanted = new Set(proposed.map((v) => v.variantId));
  const launch = (v: { likely: boolean }) => ({ isActive: v.likely, suggested: !v.likely });

  // One transaction, one apply per store at a time: a double submit waits, then finds the listings already there.
  // A big store lists several thousand sizes with their opening stock in it, hence the long timeout
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`catalog-apply:${store.id}`}))`;
    const existing = await tx.storeProduct.findMany({ where: { storeId: store.id }, select: { id: true, variantId: true, carried: true } });
    const have = new Set(existing.map((e) => e.variantId));
    // What the store confirmed it carries stays, whatever the proposal now says
    const removeIds = existing.filter((e) => !wanted.has(e.variantId) && !e.carried).map((e) => e.id);
    await tx.storeProduct.deleteMany({ where: { id: { in: removeIds } } });

    const fresh = proposed.filter((v) => v.mrp !== null && !have.has(v.variantId));
    const masters = await masterPrices(tx, fresh.map((v) => v.variantId));
    // The master price where Martly set one, else the store's discount off MRP
    const toCreate = fresh.map((v) => ({
      storeId: store.id, productId: v.productId, variantId: v.variantId,
      ...startingPrice(sellingPrice(v.mrp!, input.discountPct), masters.get(v.variantId)), stock: input.openingStock, ...launch(v),
    }));
    const branded = await createListings(tx, toCreate, userId);

    // Loose sizes go next, priced off the aisle rate the branded packs just set
    const loose = proposed.filter((v) => v.mrp === null && !have.has(v.variantId));
    const suggested = await suggestPrices(tx, store.id, loose.map((v) => v.variantId));
    const looseRows = loose.flatMap((v) => {
      const start = suggested.get(v.variantId);
      return start ? [{ storeId: store.id, productId: v.productId, variantId: v.variantId, price: start.price, stock: input.openingStock, ...launch(v) }] : [];
    });
    const looseListed = await createListings(tx, looseRows, userId);
    // Last, so the store row is locked only briefly and edits to the store don't wait behind the whole apply
    await tx.store.update({ where: { id: store.id }, data: { catalogRules: input } });

    return {
      created: branded + looseListed,
      removed: removeIds.length,
      kept: existing.length - removeIds.length,
      needsPrice: loose.length - looseRows.length,
    };
  }, { timeout: 600_000 });
}
