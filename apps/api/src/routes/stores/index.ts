import type { FastifyInstance } from "fastify";
import { Prisma } from "../../../generated/prisma/client.js";
import { createStoreSchema, updateStoreSchema, storeProductSearchQuerySchema, storeResolveQuerySchema } from "@martly/shared/schemas";
import type { ApiResponse, CategoryFacets, PaginatedResponse, StoreResolution } from "@martly/shared/types";
import { authenticate, authenticateOptional } from "../../middleware/auth.js";
import { requirePermission, requireRole } from "../../middleware/authorize.js";
import { Permission, ownBrandStoreId } from "@martly/shared/constants";
import { bySize } from "@martly/shared/listing";
import { requireOrgContext, orgScopedStoreFilter, getOrgUser, getOrgStoreIds, verifyStoreOrgAccess } from "../../middleware/org-scope.js";
import { calculateEffectivePrice } from "../../services/pricing.js";
import { storeVariant } from "../../services/units.js";
import { setByHand } from "../../services/master-price.js";
import { reviewSummaries, withAllSizes, withReviews } from "../../services/store-feed.js";
import { searchStoreProducts } from "../../services/store-search.js";
import { decorateStoreProducts, storeProductInclude } from "../../services/store-product-view.js";
import { injectAd, listingAd, type SponsoredAd } from "../../services/sponsored.js";
import { boostedListingPage, hasBoost, looseFirstPage, markBrandPicks, NO_BOOST, stapleSubcategoryIds, storeBrandBoost, type BrandBoost } from "../../services/brand-boost.js";
import { ownProductWhere } from "../../services/own-brand.js";
import type { PrismaClient } from "../../../generated/prisma/client.js";
import { getStoreDiscoveryInfo } from "../../services/store-discovery.js";
import { catalogCoverage, type CatalogCoverage } from "../../services/catalog-coverage.js";
import { recordOpeningStock } from "../../services/stock-ledger.js";
import { notifyStoreStatusChange, notifyTeamMember } from "../../services/notify/team-alerts.js";
import { categoryFacets, subcategoryIdsUnder } from "../../services/category-browse.js";
import { rankedListingFind } from "../../services/listing-order.js";
import { storeWrite, townFields, townSelect } from "../../services/towns.js";
import { hidesTemplateStores, nearbyStores, resolveStore, type CustomerStore } from "../../services/store-resolve.js";
import { refreshStoreBrands } from "../../services/store-brand-names.js";

/** A sponsored product's listings at the store, in the same shape as the rest of a category page */
async function sponsoredRows(prisma: PrismaClient, storeId: string, productId: string) {
  const rows = await prisma.storeProduct.findMany({ where: { storeId, productId, isActive: true }, include: storeProductInclude, orderBy: { price: "asc" } });
  return decorateStoreProducts(prisma, rows);
}

const CO_PURCHASE_MIN = 3;

export async function storeRoutes(app: FastifyInstance) {
  // List stores (scoped to user's org; guests see all active stores)
  app.get("/", { preHandler: [authenticateOptional] }, async (request) => {
    const { page = 1, pageSize = 20, q, organizationId, status } = request.query as { page?: number; pageSize?: number; q?: string; organizationId?: string; status?: string };
    const skip = (Number(page) - 1) * Number(pageSize);

    const where: Record<string, unknown> = {};
    const orgStoreIds = await getOrgStoreIds(request, app.prisma);
    if (orgStoreIds !== undefined) {
      where.id = { in: orgStoreIds };
    }
    // SUPER_ADMIN can filter by organizationId
    if (organizationId && getOrgUser(request).role === "SUPER_ADMIN") {
      where.organizationId = organizationId;
    }
    if (status) {
      where.status = status;
    }
    if (hidesTemplateStores(getOrgUser(request))) {
      where.organization = { isTemplate: false };
    }
    if (q) {
      where.OR = [{ name: { contains: q, mode: "insensitive" as const } }, { address: { contains: q, mode: "insensitive" as const } }];
    }

    const [stores, total] = await Promise.all([
      app.prisma.store.findMany({
        where, skip, take: Number(pageSize), orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        include: { organization: { select: { name: true, subscriptionEnabled: true } }, town: { select: townSelect } },
      }),
      app.prisma.store.count({ where }),
    ]);

    const discovery = await getStoreDiscoveryInfo(app.prisma, stores.map((s) => s.id));

    // subscriptionEnabled is true only when both org AND store have it enabled
    const data = stores.map(({ organization, ...store }) => ({
      ...store,
      ...discovery.get(store.id),
      organizationName: organization.name,
      subscriptionEnabled: store.subscriptionEnabled && organization.subscriptionEnabled,
    }));

    const response: PaginatedResponse<(typeof data)[0]> = {
      success: true,
      data,
      meta: { total, page: Number(page), pageSize: Number(pageSize), totalPages: Math.ceil(total / Number(pageSize)) },
    };
    return response;
  });

  // Get store by ID (guests allowed)
  app.get<{ Params: { id: string } }>("/:id", { preHandler: [authenticateOptional] }, async (request, reply) => {
    const result = await app.prisma.store.findUnique({
      where: { id: request.params.id },
      include: { organization: { select: { subscriptionEnabled: true, isTemplate: true } }, town: { select: townSelect } },
    });
    if (!result || (result.organization.isTemplate && hidesTemplateStores(getOrgUser(request)))) return reply.notFound("Store not found");

    if (!(await verifyStoreOrgAccess(request, app.prisma, result.id))) {
      return reply.forbidden("Access denied");
    }

    const { organization, ...store } = result;
    const data = {
      ...store,
      subscriptionEnabled: store.subscriptionEnabled && organization.subscriptionEnabled,
    };

    const response: ApiResponse<typeof data> = { success: true, data };
    return response;
  });

  // How much of the catalog this store lists, for staff adding products
  app.get<{ Params: { id: string } }>(
    "/:id/catalog-coverage",
    { preHandler: [authenticate, requirePermission(Permission.LISTING_MANAGE)] },
    async (request, reply) => {
      const store = await app.prisma.store.findUnique({ where: { id: request.params.id }, select: { id: true, organizationId: true } });
      if (!store) return reply.notFound("Store not found");
      if (!(await verifyStoreOrgAccess(request, app.prisma, store.id))) return reply.forbidden("Access denied");
      return { success: true, data: await catalogCoverage(app.prisma, store.id, store.organizationId) } satisfies ApiResponse<CatalogCoverage>;
    },
  );

  // Get nearby stores (public, sorted by distance)
  app.get("/nearby", { preHandler: [authenticateOptional] }, async (request) => {
    const { lat, lng, radius = 10 } = request.query as { lat?: string; lng?: string; radius?: number };
    const point = { lat: parseFloat(lat ?? ""), lng: parseFloat(lng ?? "") };
    if (isNaN(point.lat) || isNaN(point.lng)) return { success: true, data: [] };
    return { success: true, data: await nearbyStores(app.prisma, point, Number(radius)) };
  });

  // The store a shopper browses, picked for them: kept, nearest that delivers, their town's main store, or Martly's
  app.get("/resolve", { preHandler: [authenticateOptional] }, async (request, reply) => {
    const parsed = storeResolveQuerySchema.safeParse(request.query);
    if (!parsed.success) return reply.badRequest(parsed.error.issues[0].message);
    const resolution = await resolveStore(app.prisma, parsed.data);
    if (!resolution) return reply.notFound("No store is live yet");
    return { success: true, data: resolution } satisfies ApiResponse<StoreResolution<CustomerStore>>;
  });

  // Create store (force orgId from JWT for non-SUPER_ADMIN)
  app.post(
    "/",
    { preHandler: [authenticate, requireRole("SUPER_ADMIN", "ORG_ADMIN"), requireOrgContext] },
    async (request) => {
      const { townId, ...body } = createStoreSchema.parse(request.body);
      const user = getOrgUser(request);

      // Non-SUPER_ADMIN: force organizationId from JWT
      if (user.role !== "SUPER_ADMIN") {
        body.organizationId = user.organizationId!;
      }

      const town = await townFields(app.prisma, townId);
      // One free tier across the radius so the store can deliver; owners set their fees under Delivery charges
      const store = await storeWrite(() => app.prisma.$transaction(async (tx) => {
        const created = await tx.store.create({ data: { ...body, ...town } });
        await tx.deliveryTier.create({ data: { storeId: created.id, minDistance: 0, maxDistance: created.deliveryRadius, deliveryFee: 0 } });
        return created;
      }));

      const response: ApiResponse<typeof store> = { success: true, data: store };
      return response;
    },
  );

  // Update store (verify org access)
  app.put<{ Params: { id: string } }>(
    "/:id",
    { preHandler: [authenticate, requirePermission(Permission.STORE_SETTINGS)] },
    async (request, reply) => {
      const body = updateStoreSchema.parse(request.body);
      const existing = await app.prisma.store.findUnique({ where: { id: request.params.id } });
      if (!existing) return reply.notFound("Store not found");

      if (!(await verifyStoreOrgAccess(request, app.prisma, existing.id))) {
        return reply.forbidden("Access denied");
      }

      // The town sets the state and district brand campaigns target
      const { translations, townId, ...rest } = body;
      const town = townId ? await townFields(app.prisma, townId) : {};
      const store = await storeWrite(() => app.prisma.store.update({
        where: { id: request.params.id },
        data: { ...rest, ...town, ...(translations !== undefined ? { translations: translations ?? Prisma.DbNull } : {}) },
      }));
      if (rest.brandName !== undefined || rest.name !== undefined || translations !== undefined) await refreshStoreBrands(app.prisma);

      if (body.status && body.status !== existing.status) {
        void notifyStoreStatusChange(app.fcm, app.prisma, store, existing.status, store.status);
      }

      const response: ApiResponse<typeof store> = { success: true, data: store };
      return response;
    },
  );

  // Delete store (verify org access)
  app.delete<{ Params: { id: string } }>(
    "/:id",
    { preHandler: [authenticate, requireRole("SUPER_ADMIN", "ORG_ADMIN")] },
    async (request, reply) => {
      const existing = await app.prisma.store.findUnique({ where: { id: request.params.id } });
      if (!existing) return reply.notFound("Store not found");

      if (!(await verifyStoreOrgAccess(request, app.prisma, existing.id))) {
        return reply.forbidden("Access denied");
      }

      await app.prisma.store.delete({ where: { id: request.params.id } });

      const response: ApiResponse<null> = { success: true, data: null };
      return response;
    },
  );

  // Assign variant to store (verify org access)
  app.post<{ Params: { id: string } }>(
    "/:id/products",
    { preHandler: [authenticate, requirePermission(Permission.LISTING_MANAGE)] },
    async (request, reply) => {
      const store = await app.prisma.store.findUnique({ where: { id: request.params.id } });
      if (!store) return reply.notFound("Store not found");

      if (!(await verifyStoreOrgAccess(request, app.prisma, store.id))) {
        return reply.forbidden("Access denied");
      }

      const { variantId, price, stock } = request.body as { variantId: string; price: number; stock: number };

      const variant = await app.prisma.productVariant.findFirst({
        where: { id: variantId, product: { OR: [{ organizationId: null }, { organizationId: store.organizationId }] } },
      });
      if (!variant) return reply.notFound("Product variant not found");

      const existing = await app.prisma.storeProduct.findUnique({
        where: { storeId_variantId: { storeId: request.params.id, variantId } },
      });
      if (existing) return reply.conflict("Variant already assigned to this store");

      const storeProduct = await app.prisma.$transaction(async (tx) => {
        const created = await tx.storeProduct.create({
          data: { storeId: request.params.id, productId: variant.productId, variantId, ...setByHand(price, variant.sellingPrice), stock },
          include: { product: true, variant: true },
        });
        await recordOpeningStock(tx, [created], request.user.sub);
        return created;
      });

      const response: ApiResponse<typeof storeProduct> = {
        success: true,
        data: { ...storeProduct, variant: storeVariant(storeProduct) },
      };
      return response;
    },
  );

  // Get store products (guests allowed)
  app.get<{ Params: { id: string } }>("/:id/products", { preHandler: [authenticateOptional] }, async (request, reply) => {
    const { page = 1, pageSize = 200, isFeatured, hasDiscount, sortBy, q, categoryId, brandId, brandIds, foodType, productId, productIds } = request.query as {
      page?: number; pageSize?: number; isFeatured?: string; hasDiscount?: string; sortBy?: string; q?: string;
      categoryId?: string; brandId?: string; brandIds?: string; foodType?: string; productId?: string; productIds?: string;
    };
    // Several brands from the brand sheet; older app builds send one brandId
    const brands = brandIds ? brandIds.split(",").filter(Boolean) : brandId ? [brandId] : [];
    const skip = (Number(page) - 1) * Number(pageSize);

    const store = await app.prisma.store.findUnique({ where: { id: request.params.id }, include: { organization: { select: { isTemplate: true } } } });
    if (!store || (store.organization.isTemplate && hidesTemplateStores(getOrgUser(request)))) return reply.notFound("Store not found");

    if (!(await verifyStoreOrgAccess(request, app.prisma, store.id))) {
      return reply.forbidden("Access denied");
    }

    if (q) {
      const parsed = storeProductSearchQuerySchema.safeParse(request.query);
      if (!parsed.success) return reply.badRequest(parsed.error.issues[0].message);
      const { data, facets, searchMeta } = await searchStoreProducts(app.prisma, store, parsed.data);
      return {
        success: true,
        data,
        meta: { total: data.length, page: 1, pageSize: data.length, totalPages: 1 },
        searchMeta,
        facets,
      };
    }

    const where: Record<string, unknown> = { storeId: request.params.id, isActive: true };

    if (productIds) {
      where.productId = { in: productIds.split(",").filter(Boolean) };
    } else if (productId) {
      where.productId = productId;
    }
    if (isFeatured === "true") {
      where.isFeatured = true;
    }
    if (hasDiscount === "true") {
      const now = new Date();
      where.discountType = { not: null };
      where.discountValue = { gt: 0 };
      where.OR = [
        { discountStart: null, discountEnd: null },
        { discountStart: { lte: now }, discountEnd: null },
        { discountStart: null, discountEnd: { gte: now } },
        { discountStart: { lte: now }, discountEnd: { gte: now } },
      ];
    }
    // A plain category listing (no filters or sort the ad would break) carries one sponsored product, second
    let ad: SponsoredAd | null = null;
    // Category listings label the store's own and featured brands, and give them every third slot unless the shopper sorts
    let boost: BrandBoost | null = null;
    if (categoryId) {
      boost = await storeBrandBoost(app.prisma, store.id);
      const subcategoryIds = await subcategoryIdsUnder(app.prisma, categoryId);
      where.product = { ...(where.product as Record<string, unknown> ?? {}), subcategoryId: { in: subcategoryIds } };
      const plain = !hasDiscount && !sortBy && !brands.length && !foodType && !productId && !productIds && !isFeatured;
      ad = plain ? await listingAd(app.prisma, store, subcategoryIds) : null;
      // Kept out of the regular results on every page, so it never shows twice
      if (ad) where.productId = { notIn: [ad.productId] };
    }
    if (foodType) {
      where.product = { ...(where.product as Record<string, unknown> ?? {}), foodType };
    }
    if (brands.length) {
      // The store's own brand is a set of products rather than a brand id; another store's own brand matches nothing
      const catalogBrands = brands.filter((b) => ownBrandStoreId(b) === null);
      const anyOf: Prisma.ProductWhereInput[] = catalogBrands.length ? [{ brandId: { in: catalogBrands } }] : [];
      if (brands.some((b) => ownBrandStoreId(b) === store.id)) anyOf.push(ownProductWhere(await storeBrandBoost(app.prisma, store.id)));
      where.product = { ...(where.product as Record<string, unknown> ?? {}), OR: anyOf };
    }

    let orderBy: Record<string, string> = { createdAt: "desc" };
    if (sortBy === "price_asc") orderBy = { price: "asc" };
    else if (sortBy === "price_desc") orderBy = { price: "desc" };
    else if (sortBy === "newest") orderBy = { createdAt: "desc" };

    // id breaks ties (bulk imports share timestamps and prices) so pages never repeat or skip a listing. Unsorted, a
    // category lists its brands in ranking order
    const find = categoryId && !sortBy ? await rankedListingFind(app.prisma, store.id) : (w: Prisma.StoreProductWhereInput, from: number, take: number) =>
      app.prisma.storeProduct.findMany({ where: w, skip: from, take, include: storeProductInclude, orderBy: [orderBy, { id: "asc" }] });
    const count = (w: Prisma.StoreProductWhereInput) => app.prisma.storeProduct.count({ where: w });
    const listingWhere = where as Prisma.StoreProductWhereInput;
    // A staples aisle leads with the store's loose items; the boost then takes turns with the rest as usual
    const looseIds = categoryId && !sortBy && !brands.length ? await stapleSubcategoryIds(app.prisma) : [];
    const restBoost = boost && looseIds.length ? { ...boost, stapleSubcategoryIds: [] } : boost;
    const listingPage = (w: Prisma.StoreProductWhereInput, p: { skip: number; take: number }) => (restBoost && hasBoost(restBoost) && !sortBy && !brands.length
      ? boostedListingPage(restBoost, w, p, find, count)
      : Promise.all([find(w, p.skip, p.take), count(w)]).then(([rows, n]) => ({ rows, total: n })));
    const pageOf = { skip, take: Number(pageSize) };
    const { rows: storeProducts, total } = looseIds.length
      ? await looseFirstPage(looseIds, listingWhere, pageOf, find, count, listingPage)
      : await listingPage(listingWhere, pageOf);
    const listed = markBrandPicks(await decorateStoreProducts(app.prisma, storeProducts), boost ?? NO_BOOST);
    // One product's sizes, as its detail screen shows them: smallest first
    if (productId && !productIds && !sortBy) listed.sort((a, b) => bySize(a.variant, b.variant));
    const data = ad && Number(page) === 1 ? injectAd(listed, await sponsoredRows(app.prisma, store.id, ad.productId), ad) : listed;

    const response: PaginatedResponse<(typeof data)[0]> = {
      success: true,
      data,
      meta: { total, page: Number(page), pageSize: Number(pageSize), totalPages: Math.ceil(total / Number(pageSize)) },
    };
    return response;
  });

  // Per-subcategory product counts and top brands under a browse node, so category screens can page products
  app.get<{ Params: { id: string }; Querystring: { categoryId?: string } }>(
    "/:id/category-facets", { preHandler: [authenticateOptional] }, async (request, reply) => {
      const { categoryId } = request.query;
      if (!categoryId) return reply.badRequest("categoryId is required");
      const store = await app.prisma.store.findUnique({ where: { id: request.params.id }, select: { id: true } });
      if (!store) return reply.notFound("Store not found");
      if (!(await verifyStoreOrgAccess(request, app.prisma, store.id))) return reply.forbidden("Access denied");
      const response: ApiResponse<CategoryFacets> = { success: true, data: await categoryFacets(app.prisma, store.id, categoryId) };
      return response;
    },
  );

  // ── Product Substitutes ──────────────────────────────

  app.get<{ Params: { id: string; productId: string } }>(
    "/:id/products/:productId/substitutes",
    { preHandler: [authenticateOptional] },
    async (request, reply) => {
      const { id: storeId, productId } = request.params;

      const store = await app.prisma.store.findUnique({ where: { id: storeId } });
      if (!store) return reply.notFound("Store not found");

      // Load the target product
      const targetSp = await app.prisma.storeProduct.findFirst({
        where: { storeId, productId },
        include: { product: true, variant: true },
      });
      if (!targetSp) return reply.notFound("Product not found in this store");

      const target = targetSp.product;
      const targetPrice = Number(targetSp.price);

      // Build subcategory filter: same subcategory, or sibling subcategories (same parent category)
      let subcategoryIds: string[] = [];
      if (target.subcategoryId) {
        subcategoryIds = [target.subcategoryId];
        const subcat = await app.prisma.subcategory.findUnique({
          where: { id: target.subcategoryId },
          select: { categoryId: true },
        });
        if (subcat?.categoryId) {
          const siblings = await app.prisma.subcategory.findMany({
            where: { categoryId: subcat.categoryId },
            select: { id: true },
          });
          subcategoryIds = siblings.map((s) => s.id);
        }
      }

      // Build substitute query: similar subcategory, same foodType, price within ±50%
      const priceLow = Math.round(targetPrice * 0.5 * 100) / 100;
      const priceHigh = Math.round(targetPrice * 1.5 * 100) / 100;
      const subWhere: Record<string, unknown> = {
        storeId,
        isActive: true,
        stock: { gt: 0 },
        productId: { not: productId },
        price: { gte: priceLow, lte: priceHigh },
        product: {
          isActive: true,
          ...(subcategoryIds.length > 0 ? { subcategoryId: { in: subcategoryIds } } : {}),
          ...(target.foodType ? { foodType: target.foodType } : {}),
        },
      };

      const substitutes = await app.prisma.storeProduct.findMany({
        where: subWhere,
        include: {
          product: { include: { subcategory: true, variants: true } },
          variant: true,
        },
        orderBy: [{ price: "asc" }],
        take: 10,
      });

      // Deduplicate by product ID (keep cheapest variant per product)
      const seenProducts = new Set<string>();
      const uniqueSubs = substitutes.filter((sp) => {
        if (seenProducts.has(sp.productId)) return false;
        seenProducts.add(sp.productId);
        return true;
      }).slice(0, 5);

      // Batch-fetch review aggregates
      const reviewProductIds = [...new Set(uniqueSubs.map((sp) => sp.productId))];
      const reviewAggs = reviewProductIds.length > 0
        ? await app.prisma.review.groupBy({
            by: ["productId"],
            where: { productId: { in: reviewProductIds }, status: "APPROVED" },
            _avg: { rating: true },
            _count: { rating: true },
          })
        : [];
      const reviewMap = new Map(reviewAggs.map((r) => [r.productId, { averageRating: Math.round((r._avg.rating ?? 0) * 10) / 10, reviewCount: r._count.rating }]));

      const data = uniqueSubs.map((sp) => {
        const pricing = calculateEffectivePrice(
          sp.price as unknown as number,
          sp.variant as Parameters<typeof calculateEffectivePrice>[1],
          sp as unknown as Parameters<typeof calculateEffectivePrice>[2],
          (sp as unknown as { memberPrice: number | null }).memberPrice,
        );
        const variant = storeVariant(sp);
        const reviews = reviewMap.get(sp.productId);
        const product = reviews ? { ...sp.product, averageRating: reviews.averageRating, reviewCount: reviews.reviewCount } : sp.product;
        return { ...sp, product, variant, pricing, availableStock: sp.stock - sp.reservedStock };
      });

      return { success: true, data } satisfies ApiResponse<typeof data>;
    },
  );

  // ── Frequently Bought Together ──────────────────────

  app.get<{ Params: { id: string } }>(
    "/:id/frequently-bought-together",
    { preHandler: [authenticateOptional] },
    async (request, reply) => {
      const storeId = request.params.id;
      const { productIds: productIdsParam, exclude, limit: limitParam } = request.query as {
        productIds?: string; exclude?: string; limit?: string;
      };

      if (!productIdsParam) return reply.badRequest("productIds query parameter is required");

      const productIds = productIdsParam.split(",").filter(Boolean);
      if (productIds.length === 0) return reply.badRequest("At least one productId is required");

      const excludeIds = exclude ? exclude.split(",").filter(Boolean) : [];
      const limit = Math.min(Math.max(Number(limitParam) || 8, 1), 12);

      const store = await app.prisma.store.findUnique({ where: { id: storeId } });
      if (!store) return reply.notFound("Store not found");

      // Products bought with the given ones in DELIVERED orders (last 90 days). Only real patterns count: a pair seen in
      // CO_PURCHASE_MIN orders from as many different customers, so one shopper's habit or a one-off basket isn't "customers also bought"
      const coProductIds = await app.prisma.$queryRawUnsafe<{ product_id: string; co_count: number }[]>(
        `
        SELECT oi2.product_id, COUNT(DISTINCT oi1.order_id)::int AS co_count
        FROM order_items oi1
        JOIN order_items oi2 ON oi1.order_id = oi2.order_id AND oi1.product_id != oi2.product_id
        JOIN orders o ON o.id = oi1.order_id
        JOIN store_products sp ON sp.store_id = $1 AND sp.product_id = oi2.product_id AND sp.is_active = true AND sp.stock > 0
        WHERE oi1.product_id = ANY($2)
          AND oi2.product_id != ALL($2)
          AND o.store_id = $1
          AND o.status = 'DELIVERED'
          AND o.created_at >= NOW() - INTERVAL '90 days'
          ${excludeIds.length > 0 ? `AND sp.id != ALL($4)` : ""}
        GROUP BY oi2.product_id
        HAVING COUNT(DISTINCT oi1.order_id) >= $3 AND COUNT(DISTINCT o.user_id) >= $3
        ORDER BY co_count DESC
        LIMIT ${limit}
        `,
        storeId,
        productIds,
        CO_PURCHASE_MIN,
        ...(excludeIds.length > 0 ? [excludeIds] : []),
      );

      const resultProductIds = coProductIds.map((r) => r.product_id);

      if (resultProductIds.length === 0) {
        return { success: true, data: [] } satisfies ApiResponse<never[]>;
      }

      // Same shape as the home feed: every listed size of each product (the card groups them into a size
      // picker), minus the sizes already in the cart, with review summaries
      const products = [...new Set(resultProductIds)].slice(0, limit).map((productId) => ({ productId }));
      const sizes = (await withAllSizes(app.prisma, storeId, products)).filter((sp) => !excludeIds.includes(sp.id));
      const data = withReviews(sizes, await reviewSummaries(app.prisma, sizes.map((sp) => sp.productId)));

      return { success: true, data } satisfies ApiResponse<typeof data>;
    },
  );

  // ── Store Staff Management ─────────────────────────

  // List staff assigned to a store
  app.get<{ Params: { id: string } }>(
    "/:id/staff",
    { preHandler: [authenticate, requirePermission(Permission.TEAM_MANAGE)] },
    async (request, reply) => {
      const store = await app.prisma.store.findUnique({ where: { id: request.params.id } });
      if (!store) return reply.notFound("Store not found");

      if (!(await verifyStoreOrgAccess(request, app.prisma, store.id))) {
        return reply.forbidden("Access denied");
      }

      const assignments = await app.prisma.userStore.findMany({
        where: { storeId: request.params.id },
        include: {
          user: { select: { id: true, email: true, name: true, phone: true, role: true } },
        },
        orderBy: { createdAt: "desc" },
      });

      const data = assignments.map((a) => ({
        id: a.id,
        userId: a.userId,
        storeId: a.storeId,
        role: a.role,
        createdAt: a.createdAt,
        user: a.user,
      }));

      const response: ApiResponse<typeof data> = { success: true, data };
      return response;
    },
  );

  // Assign user to store
  app.post<{ Params: { id: string } }>(
    "/:id/staff",
    { preHandler: [authenticate, requirePermission(Permission.TEAM_MANAGE)] },
    async (request, reply) => {
      const store = await app.prisma.store.findUnique({ where: { id: request.params.id } });
      if (!store) return reply.notFound("Store not found");

      if (!(await verifyStoreOrgAccess(request, app.prisma, store.id))) {
        return reply.forbidden("Access denied");
      }

      const { userId, role } = request.body as { userId: string; role?: string };

      const targetUser = await app.prisma.user.findFirst({ where: { id: userId, deletedAt: null } });
      if (!targetUser) return reply.notFound("User not found");

      // Org admins can only assign people who aren't already staff of another organization
      if (getOrgUser(request).role !== "SUPER_ADMIN") {
        const foreignAssignment = await app.prisma.userStore.findFirst({
          where: { userId, store: { organizationId: { not: store.organizationId } } },
        });
        if (foreignAssignment) return reply.forbidden("User belongs to another organization");
      }

      // Only allow assigning STORE_MANAGER, STAFF, or RIDER
      const assignRole = role || targetUser.role;
      if (assignRole !== "STORE_MANAGER" && assignRole !== "STAFF" && assignRole !== "RIDER" && assignRole !== "ORG_ADMIN") {
        return reply.badRequest("Can only assign ORG_ADMIN, STORE_MANAGER, STAFF, or RIDER to stores");
      }

      // Check if already assigned
      const existing = await app.prisma.userStore.findUnique({
        where: { userId_storeId: { userId, storeId: request.params.id } },
      });
      if (existing) return reply.conflict("User is already assigned to this store");

      const assignment = await app.prisma.userStore.create({
        data: {
          userId,
          storeId: request.params.id,
          role: assignRole as "STORE_MANAGER" | "STAFF" | "RIDER" | "ORG_ADMIN",
        },
        include: {
          user: { select: { id: true, email: true, name: true, phone: true, role: true } },
        },
      });

      void notifyTeamMember(app.fcm, app.prisma, userId, getOrgUser(request).sub, { kind: "added", storeId: request.params.id });

      const response: ApiResponse<typeof assignment> = { success: true, data: assignment };
      return response;
    },
  );

  // Remove user from store
  app.delete<{ Params: { id: string; userId: string } }>(
    "/:id/staff/:userId",
    { preHandler: [authenticate, requirePermission(Permission.TEAM_MANAGE)] },
    async (request, reply) => {
      const store = await app.prisma.store.findUnique({ where: { id: request.params.id } });
      if (!store) return reply.notFound("Store not found");

      if (!(await verifyStoreOrgAccess(request, app.prisma, store.id))) {
        return reply.forbidden("Access denied");
      }

      const assignment = await app.prisma.userStore.findUnique({
        where: { userId_storeId: { userId: request.params.userId, storeId: request.params.id } },
      });
      if (!assignment) return reply.notFound("User is not assigned to this store");

      await app.prisma.userStore.delete({
        where: { userId_storeId: { userId: request.params.userId, storeId: request.params.id } },
      });

      void notifyTeamMember(app.fcm, app.prisma, request.params.userId, getOrgUser(request).sub, { kind: "removed", storeId: request.params.id });

      const response: ApiResponse<null> = { success: true, data: null };
      return response;
    },
  );
}
