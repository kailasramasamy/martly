import type { FastifyInstance, FastifyRequest, FastifyReply } from "fastify";
import { createStoreProductSchema, updateStoreProductSchema, bulkCreateStoreProductSchema, type UpdateStoreProductInput } from "@martly/shared/schemas";
import type { ApiResponse, PaginatedResponse } from "@martly/shared/types";
import { authenticate } from "../../middleware/auth.js";
import { requirePermission } from "../../middleware/authorize.js";
import { Permission } from "@martly/shared/constants";
import { INVENTORY_DUTIES, forbiddenStoreProductFields } from "@martly/shared/permissions";
import { applyMovement, recordOpeningStock } from "../../services/stock-ledger.js";
import { requireOrgContext, getOrgStoreIds, getOrgUser, verifyStoreOrgAccess } from "../../middleware/org-scope.js";
import { calculateEffectivePrice } from "../../services/pricing.js";
import { storeVariant } from "../../services/units.js";
import { setByHand, syncFollowers, useMasterPrice } from "../../services/master-price.js";
import { Prisma } from "../../../generated/prisma/client.js";
import { searchProductsForAdmin } from "../../services/search.js";
import { fetchRankedPage } from "../../services/ranked-page.js";
import { countIds, subcategoryFacets, type SubcategoryFacet } from "../../services/search-facets.js";

type Money = Prisma.Decimal | number | null | undefined;

/** Why a listing's price or discount can't be saved: above its MRP, over 100% off, or a flat discount that gives it away */
function pricingProblem(l: { price: number; mrp: Money; discountType?: string | null; discountValue?: Money }): string | null {
  const value = Number(l.discountValue ?? 0);
  if (l.mrp != null && l.price > Number(l.mrp)) return `Price \u20B9${l.price} is above the MRP \u20B9${Number(l.mrp)}`;
  if (l.discountType === "PERCENTAGE" && value > 100) return "A percentage discount can be at most 100%";
  if (l.discountType === "FLAT" && value >= l.price) return "A flat discount must be less than the price";
  return null;
}

/** The price a listing that follows the master price charges: the master price capped by the store's MRP */
function followedPrice(master: Money, storeMrp: Money) {
  return storeMrp == null ? Number(master) : Math.min(Number(master), Number(storeMrp));
}

function withPricing(sp: { stock: number; reservedStock: number; price: unknown; mrp?: unknown; memberPrice?: unknown; discountType: unknown; discountValue: unknown; discountStart: unknown; discountEnd: unknown; offerBuyQty?: number | null; offerGetQty?: number | null; offerStart?: Date | null; offerEnd?: Date | null; variant: { unitType: string; mrp: unknown; discountType: unknown; discountValue: unknown; discountStart: unknown; discountEnd: unknown } }) {
  const pricing = calculateEffectivePrice(
    sp.price as number,
    sp.variant as Parameters<typeof calculateEffectivePrice>[1],
    sp as Parameters<typeof calculateEffectivePrice>[2],
    sp.memberPrice as number | null | undefined,
  );
  return { ...sp, variant: storeVariant(sp), pricing, availableStock: sp.stock - sp.reservedStock };
}

export async function storeProductRoutes(app: FastifyInstance) {
  const inventoryReaders = requirePermission(...INVENTORY_DUTIES);
  const spInclude = { store: true, product: { include: { brand: true } }, variant: true } as const;

  /** Search candidates (listing → its product for ranking) plus subcategory facets, which ignore the picked subcategory */
  async function rankedListingCandidates(where: Record<string, unknown>, pickedSubcategory: string | undefined) {
    const rows = await app.prisma.storeProduct.findMany({
      where,
      select: { id: true, productId: true, product: { select: { subcategoryId: true } } },
    });
    const facets = await subcategoryFacets(app.prisma, countIds(rows.map((r) => r.product.subcategoryId)));
    const candidates = rows
      .filter((r) => !pickedSubcategory || r.product.subcategoryId === pickedSubcategory)
      .map((r) => ({ id: r.id, key: r.productId }));
    return { candidates, facets };
  }

  // List store-products (scoped to org's stores)
  app.get("/", { preHandler: [authenticate, requireOrgContext, inventoryReaders] }, async (request, reply) => {
      const { page = 1, pageSize = 20, q, storeId, productId, catalogType, stockStatus, organizationId } = request.query as {
        page?: number; pageSize?: number; q?: string; storeId?: string; productId?: string; catalogType?: string;
        stockStatus?: "in_stock" | "low_stock" | "out_of_stock"; organizationId?: string;
      };
      const skip = (Number(page) - 1) * Number(pageSize);

      const where: Record<string, unknown> = {};

      // Scope to org's stores
      const orgStoreIds = await getOrgStoreIds(request, app.prisma);
      if (orgStoreIds !== undefined) {
        where.storeId = { in: orgStoreIds };
      }

      // SUPER_ADMIN can filter by organizationId
      if (organizationId && getOrgUser(request).role === "SUPER_ADMIN") {
        const orgStores = await app.prisma.store.findMany({
          where: { organizationId },
          select: { id: true },
        });
        where.storeId = { in: orgStores.map((s: { id: string }) => s.id) };
      }

      if (storeId) {
        if (!(await verifyStoreOrgAccess(request, app.prisma, storeId))) return reply.forbidden("Access denied");
        where.storeId = storeId;
      }
      if (productId) where.productId = productId;

      const { isFeatured, isActive, subcategoryId } = request.query as { isFeatured?: string; isActive?: string; subcategoryId?: string };
      if (isActive === "true") where.isActive = true;
      else if (isActive === "false") where.isActive = false;
      if (isFeatured === "true") where.isFeatured = true;
      else if (isFeatured === "false") where.isFeatured = false;
      if (catalogType === "master") {
        where.product = { ...(where.product as Record<string, unknown> ?? {}), organizationId: null };
      } else if (catalogType === "org") {
        where.product = { ...(where.product as Record<string, unknown> ?? {}), organizationId: { not: null } };
      }
      // Ranked product search scoped to the store (unlisted included); across stores a store-name match also counts
      const ranked = q ? (await searchProductsForAdmin(app.prisma, { storeId }, q)).productIds : undefined;
      if (q && ranked) {
        where.OR = [
          { productId: { in: ranked } },
          ...(storeId ? [] : [{ store: { name: { contains: q, mode: "insensitive" } } }]),
        ];
      }

      // Stock status filter: use raw SQL to filter by computed available stock
      let stockFilteredIds: string[] | undefined;
      if (stockStatus) {
        const condition =
          stockStatus === "out_of_stock"
            ? "stock - reserved_stock <= 0"
            : stockStatus === "low_stock"
              ? "stock - reserved_stock > 0 AND stock - reserved_stock <= 5"
              : "stock - reserved_stock > 5";

        const scope = where.storeId;
        const scopeIds = typeof scope === "string" ? [scope] : (scope as { in: string[] } | undefined)?.in;
        const rows = scopeIds
          ? await app.prisma.$queryRawUnsafe<{ id: string }[]>(`SELECT id FROM store_products WHERE store_id = ANY($1) AND ${condition}`, scopeIds)
          : await app.prisma.$queryRawUnsafe<{ id: string }[]>(`SELECT id FROM store_products WHERE ${condition}`);
        stockFilteredIds = rows.map((r) => r.id);
        where.id = { in: stockFilteredIds };
      }

      const search = ranked ? await rankedListingCandidates(where, subcategoryId) : undefined;
      if (subcategoryId && !search) where.product = { ...(where.product as Record<string, unknown> ?? {}), subcategoryId };
      const { rows: storeProducts, total } = ranked && search
        ? await fetchRankedPage({
            rankedKeys: ranked,
            candidates: search.candidates,
            fetchRows: (ids) => app.prisma.storeProduct.findMany({ where: { id: { in: ids } }, include: spInclude }),
            skip,
            take: Number(pageSize),
          })
        : await Promise.all([
            app.prisma.storeProduct.findMany({ where, skip, take: Number(pageSize), orderBy: [{ createdAt: "desc" }, { id: "asc" }], include: spInclude }),
            app.prisma.storeProduct.count({ where }),
          ]).then(([rows, count]) => ({ rows, total: count }));

      const response: PaginatedResponse<ReturnType<typeof withPricing>> & { meta: { facets?: { subcategories: SubcategoryFacet[] } } } = {
        success: true,
        data: storeProducts.map(withPricing),
        meta: {
          total, page: Number(page), pageSize: Number(pageSize), totalPages: Math.ceil(total / Number(pageSize)),
          ...(search ? { facets: { subcategories: search.facets } } : {}),
        },
      };
      return response;
    },
  );

  // Get single store-product (verify org access)
  app.get<{ Params: { id: string } }>("/:id", { preHandler: [authenticate, requireOrgContext, inventoryReaders] }, async (request, reply) => {
      const storeProduct = await app.prisma.storeProduct.findUnique({
        where: { id: request.params.id },
        include: spInclude,
      });
      if (!storeProduct) return reply.notFound("Store product not found");

      if (!(await verifyStoreOrgAccess(request, app.prisma, storeProduct.storeId))) {
        return reply.forbidden("Access denied");
      }

      const response: ApiResponse<ReturnType<typeof withPricing>> = { success: true, data: withPricing(storeProduct) };
      return response;
    },
  );

  /** A store may stock master catalog products and its own organization's products only */
  async function usableByStore(storeId: string) {
    const store = await app.prisma.store.findUnique({ where: { id: storeId }, select: { organizationId: true } });
    if (!store) return { id: { in: [] as string[] } };
    return { OR: [{ organizationId: null }, { organizationId: store.organizationId }] };
  }

  // Create store-product (verify store belongs to org)
  app.post(
    "/",
    { preHandler: [authenticate, requirePermission(Permission.LISTING_MANAGE)] },
    async (request, reply) => {
      const body = createStoreProductSchema.parse(request.body);

      // Verify store belongs to user's org
      if (!(await verifyStoreOrgAccess(request, app.prisma, body.storeId))) {
        return reply.forbidden("Access denied to this store");
      }

      const variant = await app.prisma.productVariant.findFirst({
        where: { id: body.variantId, product: await usableByStore(body.storeId) },
      });
      if (!variant) return reply.notFound("Product variant not found");
      const problem = pricingProblem({ ...body, mrp: variant.mrp });
      if (problem) return reply.badRequest(problem);

      const existing = await app.prisma.storeProduct.findUnique({
        where: { storeId_variantId: { storeId: body.storeId, variantId: body.variantId } },
      });
      if (existing) return reply.conflict("Variant already assigned to this store");

      const storeProduct = await app.prisma.$transaction(async (tx) => {
        const created = await tx.storeProduct.create({
        data: {
          storeId: body.storeId,
          productId: variant.productId,
          variantId: body.variantId,
          ...setByHand(body.price, variant.sellingPrice),
          stock: body.stock,
          discountType: body.discountType ?? undefined,
          discountValue: body.discountValue ?? undefined,
          discountStart: body.discountStart ?? undefined,
          discountEnd: body.discountEnd ?? undefined,
          offerBuyQty: body.offerBuyQty ?? undefined,
          offerGetQty: body.offerGetQty ?? undefined,
          offerStart: body.offerStart ?? undefined,
          offerEnd: body.offerEnd ?? undefined,
        },
        include: spInclude,
        });
        await recordOpeningStock(tx, [created], request.user.sub);
        return created;
      });

      const response: ApiResponse<ReturnType<typeof withPricing>> = { success: true, data: withPricing(storeProduct) };
      return response;
    },
  );

  // Bulk create store-products (verify store belongs to org)
  app.post(
    "/bulk",
    { preHandler: [authenticate, requirePermission(Permission.LISTING_MANAGE)] },
    async (request, reply) => {
      const body = bulkCreateStoreProductSchema.parse(request.body);

      // Verify store belongs to user's org
      if (!(await verifyStoreOrgAccess(request, app.prisma, body.storeId))) {
        return reply.forbidden("Access denied to this store");
      }

      const variantIds = body.items.map((i) => i.variantId);
      const variants = await app.prisma.productVariant.findMany({
        where: { id: { in: variantIds }, product: await usableByStore(body.storeId) },
      });
      const variantMap = new Map(variants.map((v) => [v.id, v]));

      const existingAssignments = await app.prisma.storeProduct.findMany({
        where: { storeId: body.storeId, variantId: { in: variantIds } },
        select: { variantId: true },
      });
      const existingSet = new Set(existingAssignments.map((e) => e.variantId));
      const adding = body.items.filter((item) => !existingSet.has(item.variantId) && variantMap.has(item.variantId));
      for (const item of adding) {
        const v = variantMap.get(item.variantId)!;
        const problem = pricingProblem({ ...item, mrp: v.mrp });
        if (problem) return reply.badRequest(`${v.name}: ${problem}`);
      }

      const toCreate = adding
        .map((item) => ({
          storeId: body.storeId,
          productId: variantMap.get(item.variantId)!.productId,
          variantId: item.variantId,
          ...setByHand(item.price, variantMap.get(item.variantId)!.sellingPrice),
          stock: item.stock,
          // Picked by hand, so the store carries it
          carried: true,
          discountType: item.discountType ?? undefined,
          discountValue: item.discountValue ?? undefined,
          discountStart: item.discountStart ?? undefined,
          discountEnd: item.discountEnd ?? undefined,
        }));

      let created = 0;
      if (toCreate.length > 0) {
        created = await app.prisma.$transaction(async (tx) => {
          const rows = await tx.storeProduct.createManyAndReturn({ data: toCreate, select: { id: true, storeId: true, stock: true } });
          await recordOpeningStock(tx, rows, request.user.sub);
          return rows.length;
        });
      }

      const response: ApiResponse<{ created: number; skipped: number }> = {
        success: true,
        data: { created, skipped: body.items.length - created },
      };
      return response;
    },
  );

  /**
   * Writes a listing edit. A typed price, MRP or discount must make sense against the MRP the listing ends up with; a
   * listing that follows the master price takes it again when its MRP changes, so a lower MRP brings its price down.
   */
  async function saveListing(existing: Prisma.StoreProductGetPayload<object>, body: UpdateStoreProductInput, changed: Record<string, unknown>, userId: string) {
    const { stock, ownPrice, ...fields } = body;
    // Setting the price or MRP by hand settles the listing's price review too
    const reviewed = "price" in changed || "mrp" in changed
      ? { priceReviewedAt: new Date(), priceReviewedById: userId, priceReviewOutcome: "CHANGED" as const }
      : {};
    return app.prisma.$transaction(async (tx) => {
      if (stock !== undefined && stock !== existing.stock) {
        await applyMovement(tx, { storeProductId: existing.id, quantity: stock - existing.stock, type: "MANUAL", note: "Stock edited", userId });
      }
      const variant = await tx.productVariant.findUniqueOrThrow({ where: { id: existing.variantId }, select: { sellingPrice: true, mrp: true } });
      const storeMrp = body.mrp === undefined ? existing.mrp : body.mrp;
      const priced = "price" in changed ? setByHand(body.price!, variant.sellingPrice, storeMrp) : null;
      // Only a size with a master price has one to follow; without it the listing's own price stands and is checked
      const follows = variant.sellingPrice !== null && (ownPrice === false || !(priced?.ownPrice ?? existing.ownPrice));
      const problem = ["price", "mrp", "discountType", "discountValue"].some((f) => f in changed) && pricingProblem({
        price: follows ? followedPrice(variant.sellingPrice, storeMrp) : body.price ?? Number(existing.price),
        // A follower is capped by its MRP when it takes the master price below
        mrp: follows ? null : storeMrp ?? variant.mrp,
        discountType: body.discountType === undefined ? existing.discountType : body.discountType,
        discountValue: body.discountValue === undefined ? existing.discountValue : body.discountValue,
      });
      if (problem) throw Object.assign(new Error(problem), { statusCode: 400 });
      await tx.storeProduct.update({ where: { id: existing.id }, data: { ...fields, ...(priced ?? {}), ...reviewed } });
      if (ownPrice === false) await useMasterPrice(tx, [existing.id]);
      else if (follows && "mrp" in changed) await syncFollowers(tx, Prisma.sql`${existing.variantId}`, [existing.id]);
      return tx.storeProduct.findUniqueOrThrow({ where: { id: existing.id }, include: spInclude });
    });
  }

  // Update store-product (verify org access)
  const updateHandler = async (request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) => {
    const body = updateStoreProductSchema.parse(request.body);
    const existing = await app.prisma.storeProduct.findUnique({ where: { id: request.params.id } });
    if (!existing) return reply.notFound("Store product not found");
    // Forms resend unchanged fields; only fields whose value actually changes need permission
    const changed = Object.fromEntries(Object.entries(body).filter(([field, value]) =>
      String(value ?? null) !== String((existing as Record<string, unknown>)[field] ?? null)));
    const denied = forbiddenStoreProductFields(request.user, changed);
    if (denied.length > 0) return reply.forbidden(`You can't change: ${denied.join(", ")}`);

    if (!(await verifyStoreOrgAccess(request, app.prisma, existing.storeId))) {
      return reply.forbidden("Access denied");
    }

    const storeProduct = await saveListing(existing, body, changed, request.user.sub);
    const response: ApiResponse<ReturnType<typeof withPricing>> = { success: true, data: withPricing(storeProduct) };
    return response;
  };

  // Each changed field is checked against its own permission in the handler
  const updateOpts = { preHandler: [authenticate] };
  app.put<{ Params: { id: string } }>("/:id", updateOpts, updateHandler);
  app.patch<{ Params: { id: string } }>("/:id", updateOpts, updateHandler);

  // Delete store-product (verify org access)
  app.delete<{ Params: { id: string } }>(
    "/:id",
    { preHandler: [authenticate, requirePermission(Permission.LISTING_MANAGE)] },
    async (request, reply) => {
      const existing = await app.prisma.storeProduct.findUnique({ where: { id: request.params.id } });
      if (!existing) return reply.notFound("Store product not found");

      if (!(await verifyStoreOrgAccess(request, app.prisma, existing.storeId))) {
        return reply.forbidden("Access denied");
      }

      await app.prisma.storeProduct.delete({ where: { id: request.params.id } });

      const response: ApiResponse<null> = { success: true, data: null };
      return response;
    },
  );
}
