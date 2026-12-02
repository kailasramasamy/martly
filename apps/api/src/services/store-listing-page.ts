import type { Prisma, PrismaClient } from "../../generated/prisma/client.js";
import { ownBrandStoreId } from "@martly/shared/constants";
import { bySize } from "@martly/shared/listing";
import { subcategoryIdsUnder } from "./category-browse.js";
import { rankedListingFind } from "./listing-order.js";
import { injectAd, listingAd, type SponsoredAd } from "./sponsored.js";
import { boostedListingPage, hasBoost, looseFirstPage, markBrandPicks, NO_BOOST, stapleSubcategoryIds, storeBrandBoost, type BrandBoost } from "./brand-boost.js";
import { ownProductWhere } from "./own-brand.js";
import { decorateStoreProducts, storeProductInclude } from "./store-product-view.js";

export interface ListingQuery {
  page?: number; pageSize?: number; isFeatured?: string; hasDiscount?: string; sortBy?: string; q?: string;
  categoryId?: string; brandId?: string; brandIds?: string; foodType?: string; productId?: string; productIds?: string;
}

type ListingStore = { id: string; organizationId: string };

/** A sponsored product's listings at the store, in the same shape as the rest of a category page */
async function sponsoredRows(prisma: PrismaClient, storeId: string, productId: string) {
  const rows = await prisma.storeProduct.findMany({ where: { storeId, productId, isActive: true }, include: storeProductInclude, orderBy: { price: "asc" } });
  return decorateStoreProducts(prisma, rows);
}

/** Several brands from the brand sheet; older app builds send one brandId */
function requestedBrands(query: ListingQuery): string[] {
  return query.brandIds ? query.brandIds.split(",").filter(Boolean) : query.brandId ? [query.brandId] : [];
}

function discountWhere(now: Date): Prisma.StoreProductWhereInput {
  return {
    discountType: { not: null },
    discountValue: { gt: 0 },
    OR: [
      { discountStart: null, discountEnd: null },
      { discountStart: { lte: now }, discountEnd: null },
      { discountStart: null, discountEnd: { gte: now } },
      { discountStart: { lte: now }, discountEnd: { gte: now } },
    ],
  };
}

/** The store's own brand is a set of products rather than a brand id; another store's own brand matches nothing */
async function brandFilter(prisma: PrismaClient, storeId: string, brands: string[]): Promise<Prisma.ProductWhereInput> {
  const catalogBrands = brands.filter((b) => ownBrandStoreId(b) === null);
  const anyOf: Prisma.ProductWhereInput[] = catalogBrands.length ? [{ brandId: { in: catalogBrands } }] : [];
  if (brands.some((b) => ownBrandStoreId(b) === storeId)) anyOf.push(ownProductWhere(await storeBrandBoost(prisma, storeId)));
  return { OR: anyOf };
}

interface BuiltListing { where: Prisma.StoreProductWhereInput; ad: SponsoredAd | null; boost: BrandBoost | null }

async function buildListingWhere(prisma: PrismaClient, store: ListingStore, query: ListingQuery, brands: string[]): Promise<BuiltListing> {
  const { categoryId, productId, productIds, isFeatured, hasDiscount, sortBy, foodType } = query;
  const where: Prisma.StoreProductWhereInput = { storeId: store.id, isActive: true };
  let productWhere: Prisma.ProductWhereInput = {};

  if (productIds) where.productId = { in: productIds.split(",").filter(Boolean) };
  else if (productId) where.productId = productId;
  if (isFeatured === "true") where.isFeatured = true;
  if (hasDiscount === "true") Object.assign(where, discountWhere(new Date()));

  // A plain category listing (no filters or sort the ad would break) carries one sponsored product, second
  let ad: SponsoredAd | null = null;
  // Category listings label the store's own and featured brands, and give them every third slot unless the shopper sorts
  let boost: BrandBoost | null = null;
  if (categoryId) {
    boost = await storeBrandBoost(prisma, store.id);
    const subcategoryIds = await subcategoryIdsUnder(prisma, categoryId);
    productWhere = { ...productWhere, subcategoryId: { in: subcategoryIds } };
    const plain = !hasDiscount && !sortBy && !brands.length && !foodType && !productId && !productIds && !isFeatured;
    ad = plain ? await listingAd(prisma, store, subcategoryIds) : null;
    // Kept out of the regular results on every page, so it never shows twice
    if (ad) where.productId = { notIn: [ad.productId] };
  }
  if (foodType) productWhere = { ...productWhere, foodType: foodType as Prisma.ProductWhereInput["foodType"] };
  if (brands.length) productWhere = { ...productWhere, ...(await brandFilter(prisma, store.id, brands)) };
  if (Object.keys(productWhere).length) where.product = productWhere;
  return { where, ad, boost };
}

function listingOrderBy(sortBy?: string): Record<string, string> {
  if (sortBy === "price_asc") return { price: "asc" };
  if (sortBy === "price_desc") return { price: "desc" };
  return { createdAt: "desc" };
}

/** One page of rows and the total, in category ranking, brand-boosted or loose-first order as the query calls for */
async function pageRows(prisma: PrismaClient, store: ListingStore, query: ListingQuery, built: BuiltListing, brands: string[]) {
  const { categoryId, sortBy } = query;
  const orderBy = listingOrderBy(sortBy);
  // id breaks ties (bulk imports share timestamps and prices) so pages never repeat or skip a listing. Unsorted, a
  // category lists its brands in ranking order
  const find = categoryId && !sortBy ? await rankedListingFind(prisma, store.id) : (w: Prisma.StoreProductWhereInput, from: number, take: number) =>
    prisma.storeProduct.findMany({ where: w, skip: from, take, include: storeProductInclude, orderBy: [orderBy, { id: "asc" }] });
  const count = (w: Prisma.StoreProductWhereInput) => prisma.storeProduct.count({ where: w });
  // A staples aisle leads with the store's loose items; the boost then takes turns with the rest as usual
  const looseIds = categoryId && !sortBy && !brands.length ? await stapleSubcategoryIds(prisma) : [];
  const restBoost = built.boost && looseIds.length ? { ...built.boost, stapleSubcategoryIds: [] } : built.boost;
  const listingPage = (w: Prisma.StoreProductWhereInput, p: { skip: number; take: number }) => (restBoost && hasBoost(restBoost) && !sortBy && !brands.length
    ? boostedListingPage(restBoost, w, p, find, count)
    : Promise.all([find(w, p.skip, p.take), count(w)]).then(([rows, n]) => ({ rows, total: n })));
  const pageOf = { skip: (Number(query.page ?? 1) - 1) * Number(query.pageSize ?? 200), take: Number(query.pageSize ?? 200) };
  return looseIds.length ? looseFirstPage(looseIds, built.where, pageOf, find, count, listingPage) : listingPage(built.where, pageOf);
}

/** A page of the store's active listings for a category or filter view, with brand picks marked and the sponsored product injected on page 1 */
export async function storeListingPage(prisma: PrismaClient, store: ListingStore, query: ListingQuery) {
  const brands = requestedBrands(query);
  const built = await buildListingWhere(prisma, store, query, brands);
  const { rows, total } = await pageRows(prisma, store, query, built, brands);
  const listed = markBrandPicks(await decorateStoreProducts(prisma, rows), built.boost ?? NO_BOOST);
  // One product's sizes, as its detail screen shows them: smallest first
  if (query.productId && !query.productIds && !query.sortBy) listed.sort((a, b) => bySize(a.variant, b.variant));
  const data = built.ad && Number(query.page ?? 1) === 1 ? injectAd(listed, await sponsoredRows(prisma, store.id, built.ad.productId), built.ad) : listed;
  return { data, total };
}
