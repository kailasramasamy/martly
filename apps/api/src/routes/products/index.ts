import type { FastifyInstance, FastifyRequest } from "fastify";
import { Prisma } from "../../../generated/prisma/index.js";
import { createProductSchema, updateProductSchema, type UpdateProductInput } from "@martly/shared/schemas";
import type { ApiResponse, PaginatedResponse } from "@martly/shared/types";
import { authenticate, authenticateOptional } from "../../middleware/auth.js";
import { requirePermission } from "../../middleware/authorize.js";
import { assertBrandUsable } from "../../services/brands.js";
import { Permission } from "@martly/shared/constants";
import { getOrgUser, getOrgStoreIds } from "../../middleware/org-scope.js";
import type { JwtUser } from "../../types/jwt.js";
import { formatVariantUnits, storeVariant } from "../../services/units.js";
import { searchProductsForAdmin } from "../../services/search.js";
import { fetchRankedPage } from "../../services/ranked-page.js";
import { brandFacets, countIds, inSearchOrder, subcategoryFacets, type SubcategoryFacet } from "../../services/search-facets.js";
import { translateNewProduct } from "../../services/translate/product.js";
import { applyProductPacks } from "../../services/pack-images.js";
import { storeBrandOf } from "../../services/own-brand.js";
import { chargeListing } from "../../services/marketing/listing-credits.js";
import { deleteProduct } from "../../services/product-delete.js";
import { redrawVariantSketch } from "../../services/item-sketch/redraw.js";
import { startingPrice, syncFollowers } from "../../services/master-price.js";
import { NEEDED_ITEM_SIZES } from "@martly/shared/item-size";

const ITEM_SIZE_FIELDS = ["lengthMm", "widthMm", "heightMm", "topDiameterMm", "baseDiameterMm"] as const;

const itemSizeChanged = (before: Record<(typeof ITEM_SIZE_FIELDS)[number], number | null>, update: Partial<Record<(typeof ITEM_SIZE_FIELDS)[number], number | null>>) =>
  ITEM_SIZE_FIELDS.some((field) => update[field] !== undefined && update[field] !== before[field]);

  // Shared helper: build visibility + catalogType where clause
  function buildVisibilityFilter(user: { role: string; organizationId?: string | null }, catalogType?: string) {
    const where: Record<string, unknown> = {};
    if (user.role === "SUPER_ADMIN") {
      // SUPER_ADMIN sees all products
    } else if (user.role === "CUSTOMER" || user.role === "GUEST") {
      where.organizationId = null;
      where.isDraft = false;
    } else {
      // Master drafts stay with Super Admin until launched; a member with no organization sees only the master catalog
      where.OR = user.organizationId
        ? [{ organizationId: null, isDraft: false }, { organizationId: user.organizationId }]
        : [{ organizationId: null, isDraft: false }];
    }
    if (catalogType === "master") {
      delete where.OR;
      where.organizationId = null;
      if (user.role !== "SUPER_ADMIN") where.isDraft = false;
    } else if (catalogType === "org") {
      delete where.OR;
      // Only SUPER_ADMIN may browse every org's catalog; others see their own org's products (or none)
      if (user.role === "SUPER_ADMIN") where.organizationId = { not: null };
      else if (user.organizationId) where.organizationId = user.organizationId;
      else where.id = { in: [] };
    }
    return where;
  }

  // Format unitType on variants (and nested store-product variants) for API responses
  function formatProductUnits<T extends Record<string, unknown>>(product: T): T {
    const result: Record<string, unknown> = { ...product };
    if (Array.isArray(result.variants)) {
      result.variants = formatVariantUnits(result.variants as { unitType: string }[]);
    }
    if (Array.isArray(result.storeProducts)) {
      result.storeProducts = (result.storeProducts as { mrp?: unknown; variant?: { unitType: string; mrp: unknown } }[]).map((sp) =>
        sp.variant ? { ...sp, variant: storeVariant({ mrp: sp.mrp, variant: sp.variant }) } : sp,
      );
    }
    return result as T;
  }

/** Master products are Super Admin's to change; org products belong to members of that org */
function editDenial(user: JwtUser, product: { organizationId: string | null }): string | null {
  if (product.organizationId === null) return user.role === "SUPER_ADMIN" ? null : "Only Super Admin can edit master catalog products";
  if (user.role === "SUPER_ADMIN") return "Super Admin cannot edit org-specific products";
  return user.organizationId === product.organizationId ? null : "Access denied";
}

export async function productRoutes(app: FastifyInstance) {

  // Product facets — counts by category and productType (guests allowed)
  app.get("/facets", { preHandler: [authenticateOptional] }, async (request) => {
    const { catalogType } = request.query as { catalogType?: string };
    const user = getOrgUser(request);
    const where = buildVisibilityFilter(user, catalogType);

    const [subcategoryGroups, typeGroups, subcategoryList] = await Promise.all([
      app.prisma.product.groupBy({
        by: ["subcategoryId"],
        where: where as Prisma.ProductWhereInput,
        _count: true,
      }),
      app.prisma.product.groupBy({
        by: ["productType"],
        where: where as Prisma.ProductWhereInput,
        _count: true,
      }),
      app.prisma.subcategory.findMany({ select: { id: true, name: true } }),
    ]);

    const subcatNameMap = new Map(subcategoryList.map((c) => [c.id, c.name]));

    return {
      success: true,
      data: {
        subcategories: subcategoryGroups
          .filter((g) => g.subcategoryId != null)
          .map((g) => ({ id: g.subcategoryId!, name: subcatNameMap.get(g.subcategoryId!) ?? "Unknown", count: g._count }))
          .sort((a, b) => b.count - a.count),
        productTypes: typeGroups
          .filter((g) => g.productType != null)
          .map((g) => ({ type: g.productType!, count: g._count }))
          .sort((a, b) => b.count - a.count),
      },
    };
  });

  /**
   * Search candidates plus their subcategory and brand facets. Each facet ignores its own pick (but keeps every
   * other filter) so the chips stay visible for switching between "Liquid", "Powder", "Bar" or between brands.
   */
  async function rankedCandidates(where: Record<string, unknown>) {
    const pickedSub = typeof where.subcategoryId === "string" ? where.subcategoryId : undefined;
    const pickedBrand = typeof where.brandId === "string" ? where.brandId : undefined;
    const rows = await app.prisma.product.findMany({
      where: { ...where, ...(pickedSub ? { subcategoryId: undefined } : {}), ...(pickedBrand ? { brandId: undefined } : {}) },
      select: { id: true, subcategoryId: true, brandId: true },
    });
    const inSub = rows.filter((r) => !pickedSub || r.subcategoryId === pickedSub);
    const inBrand = rows.filter((r) => !pickedBrand || r.brandId === pickedBrand);
    const [subcategories, brands] = await Promise.all([
      subcategoryFacets(app.prisma, countIds(inBrand.map((r) => r.subcategoryId))),
      brandFacets(app.prisma, countIds(inSub.map((r) => r.brandId))),
    ]);
    const candidates = inSub.filter((r) => !pickedBrand || r.brandId === pickedBrand).map((r) => ({ id: r.id, key: r.id }));
    const facets = {
      subcategories: inSearchOrder(subcategories, countIds(rows.map((r) => r.subcategoryId))),
      brands: inSearchOrder(brands, countIds(rows.map((r) => r.brandId))),
    };
    return { candidates, facets };
  }

  /** Facets for an unsearched list (e.g. a brand or subcategory page), counted in SQL; each ignores its own pick */
  async function listFacets(where: Record<string, unknown>) {
    const without = (key: string) => (typeof where[key] === "string" ? { ...where, [key]: undefined } : where);
    const countBy = async (by: "subcategoryId" | "brandId") => {
      const groups = await app.prisma.product.groupBy({ by: [by], where: without(by), _count: { _all: true } });
      return new Map(groups.filter((g) => g[by]).map((g) => [g[by] as string, g._count._all]));
    };
    const [subCounts, brandCounts] = await Promise.all([countBy("subcategoryId"), countBy("brandId")]);
    const [subcategories, brands] = await Promise.all([subcategoryFacets(app.prisma, subCounts), brandFacets(app.prisma, brandCounts)]);
    return { subcategories, brands };
  }

  /** The stores a caller's store filters cover: every store for Super Admin (undefined), none for shoppers and guests */
  async function callerStoreIds(request: FastifyRequest): Promise<string[] | undefined> {
    if (getOrgUser(request).role === "SUPER_ADMIN") return undefined;
    return (await getOrgStoreIds(request, app.prisma)) ?? [];
  }

  /** Adds a clause to a product filter alongside whatever it already has */
  function andWith(where: Record<string, unknown>, clause: Record<string, unknown>) {
    where.AND = [...(Array.isArray(where.AND) ? (where.AND as unknown[]) : []), clause];
  }

  /** Product ids with a listing at the given stores (any store when undefined) */
  async function listedIds(storeIds: string[] | undefined, masterOnly = false) {
    const rows = await app.prisma.storeProduct.findMany({
      where: { ...(storeIds ? { storeId: { in: storeIds } } : {}), ...(masterOnly ? { product: { organizationId: null } } : {}) },
      select: { productId: true },
      distinct: ["productId"],
    });
    return rows.map((r) => r.productId);
  }

  /** Narrows a product filter to a department, category or subcategory, the most specific one given */
  async function applyTaxonomy(where: Record<string, unknown>, q: { subcategoryId?: string; categoryId?: string; departmentId?: string }) {
    if (q.subcategoryId) {
      where.subcategoryId = q.subcategoryId;
      return;
    }
    if (!q.categoryId && !q.departmentId) return;
    const category = q.categoryId ? { categoryId: q.categoryId } : { category: { departmentId: q.departmentId } };
    const subs = await app.prisma.subcategory.findMany({ where: category, select: { id: true } });
    where.subcategoryId = { in: subs.map((s) => s.id) };
  }

  type ListQuery = {
    page?: number; pageSize?: number; q?: string; subcategoryId?: string; categoryId?: string;
    departmentId?: string; brandId?: string; foodType?: string; productType?: string; catalogType?: string;
    scope?: string; hasStoreProducts?: string; includeStoreProducts?: string; organizationId?: string; withFacets?: string;
  };

  /** The product filter for a list request, and the caller's stores for listing filters (undefined = all, Super Admin) */
  async function listFilter(request: FastifyRequest, query: ListQuery) {
    const user = getOrgUser(request);
    const orgRelevant = query.scope === "org-relevant" && !!user.organizationId && user.role !== "SUPER_ADMIN";
    // scope=org-relevant skips catalogType (it sets its own visibility)
    const where = buildVisibilityFilter(user, orgRelevant ? undefined : query.catalogType);
    const storeIds = orgRelevant || query.hasStoreProducts === "true" || query.includeStoreProducts === "true"
      ? await callerStoreIds(request)
      : undefined;

    // scope=org-relevant: the org's own products plus master products listed at its stores
    if (orgRelevant) {
      delete where.organizationId;
      where.OR = [{ organizationId: user.organizationId }, { id: { in: await listedIds(storeIds, true) } }];
    }
    if (query.hasStoreProducts === "true") andWith(where, { id: { in: await listedIds(storeIds) } });

    // Same engine as shopper search (whole-word & brand-aware ranking, fuzzy fallback), over the whole catalog
    const ranked = query.q ? (await searchProductsForAdmin(app.prisma, {}, query.q)).productIds : undefined;
    if (ranked) andWith(where, { id: { in: ranked } });
    await applyTaxonomy(where, query);
    if (query.brandId) where.brandId = query.brandId;
    if (query.foodType) where.foodType = query.foodType;
    if (query.productType) where.productType = query.productType;
    if (query.organizationId && user.role === "SUPER_ADMIN") where.organizationId = query.organizationId;
    return { where, storeIds, ranked };
  }

  // List products (guests see master catalog only)
  app.get("/", { preHandler: [authenticateOptional] }, async (request) => {
    const query = request.query as ListQuery;
    const { page = 1, pageSize = 20, includeStoreProducts, withFacets } = query;
    const skip = (Number(page) - 1) * Number(pageSize);
    const { where, storeIds, ranked } = await listFilter(request, query);

    // Build include — optionally include store-products
    const include: Prisma.ProductInclude = { subcategory: { include: { category: { include: { department: true } } } }, brand: true, variants: true, organization: { select: { id: true, name: true } } };
    if (includeStoreProducts === "true") {
      include.storeProducts = {
        ...(storeIds ? { where: { storeId: { in: storeIds } } } : {}),
        include: { store: { select: { id: true, name: true } }, variant: true },
      };
    }

    const search = ranked ? await rankedCandidates(where) : undefined;
    const { rows: products, total } = ranked && search
      ? await fetchRankedPage({
          rankedKeys: ranked,
          candidates: search.candidates,
          fetchRows: (ids) => app.prisma.product.findMany({ where: { id: { in: ids } }, include }),
          skip,
          take: Number(pageSize),
        })
      : await Promise.all([
          app.prisma.product.findMany({ where, skip, take: Number(pageSize), orderBy: [{ createdAt: "desc" }, { id: "asc" }], include }),
          app.prisma.product.count({ where }),
        ]).then(([rows, count]) => ({ rows, total: count }));

    const response: PaginatedResponse<(typeof products)[0]> & { meta: { facets?: { subcategories: SubcategoryFacet[]; brands?: SubcategoryFacet[] } } } = {
      success: true,
      data: products.map(formatProductUnits),
      meta: {
        total, page: Number(page), pageSize: Number(pageSize), totalPages: Math.ceil(total / Number(pageSize)),
        ...(search
          ? { facets: search.facets }
          : withFacets === "true" ? { facets: await listFacets(where) } : {}),
      },
    };
    return response;
  });

  // Get product by ID (guests can read master products)
  app.get<{ Params: { id: string }; Querystring: { storeId?: string } }>("/:id", { preHandler: [authenticateOptional] }, async (request, reply) => {
    const product = await app.prisma.product.findUnique({
      where: { id: request.params.id },
      include: {
        subcategory: { include: { category: { include: { department: true } } } },
        brand: true,
        variants: true,
      },
    });
    if (!product) return reply.notFound("Product not found");

    const user = getOrgUser(request);
    // Seen from a store: its own pack images replace the catalog photos, and its own staples carry the store as their brand
    const { storeId } = request.query;
    const storeBrand = storeId ? await storeBrandOf(app.prisma, storeId, product) : null;
    const formatted = formatProductUnits(product);
    const data = storeId ? { ...applyProductPacks(storeId, formatted), brand: storeBrand ?? formatted.brand } : formatted;

    // Master and org products alike: anyone can read (customers browse products from any org via stores)
    const response: ApiResponse<typeof data> = { success: true, data };
    return response;
  });

  /** List a new org product in the stores the creator works in (optionally narrowed to the requested ones) */
  async function listInStores(
    request: FastifyRequest,
    product: { id: string; variants: { id: string; mrp: Prisma.Decimal | null; sellingPrice: Prisma.Decimal | null }[] },
    organizationId: string,
    requestedStoreIds: string[] | undefined,
    isActive: boolean,
  ) {
    const accessible = await getOrgStoreIds(request, app.prisma);
    const stores = await app.prisma.store.findMany({
      where: {
        organizationId,
        status: "ACTIVE",
        id: { in: (requestedStoreIds?.length ? requestedStoreIds : accessible ?? []).filter((id) => !accessible || accessible.includes(id)) },
      },
      select: { id: true },
    });
    const data = stores.flatMap((store) =>
      product.variants.map((v) => ({
        storeId: store.id,
        productId: product.id,
        variantId: v.id,
        ...startingPrice(v.mrp != null ? Number(v.mrp) : 0, v.sellingPrice),
        stock: 0,
        isActive,
      })),
    );
    if (data.length > 0) await app.prisma.storeProduct.createMany({ data });
  }

  /** A master selling price may never be above the size's MRP */
  function priceAboveMrp(v: { name?: string; mrp?: number | null; sellingPrice?: number | null }, before: { name: string; mrp: Prisma.Decimal | null; sellingPrice: Prisma.Decimal | null } | null) {
    const mrp = v.mrp !== undefined ? v.mrp : before?.mrp ?? null;
    const price = v.sellingPrice !== undefined ? v.sellingPrice : before?.sellingPrice ?? null;
    if (mrp === null || price === null || Number(price) <= Number(mrp)) return null;
    return `${v.name ?? before?.name}: selling price ₹${Number(price)} is above the MRP ₹${Number(mrp)}`;
  }

  // Create product with variants (SUPER_ADMIN → master catalog, org members → their org's catalog)
  app.post(
    "/",
    { preHandler: [authenticate, requirePermission(Permission.CATALOG_PRODUCTS)] },
    async (request) => {
      const body = createProductSchema.parse(request.body);
      const { variants: variantsInput, nutritionalInfo, organizationId: _bodyOrgId, storeIds: requestedStoreIds, translations, draft, ...productData } = body;
      const user = getOrgUser(request);

      // SUPER_ADMIN: always master catalog (organizationId = null); org members: their organization from the JWT
      if (user.role !== "SUPER_ADMIN" && !user.organizationId) throw Object.assign(new Error("Select an organization first"), { statusCode: 400 });
      const organizationId = user.role === "SUPER_ADMIN" ? null : user.organizationId!;
      await assertBrandUsable(app.prisma, productData.brandId, organizationId);

      const variantsToCreate = variantsInput && variantsInput.length > 0
        ? variantsInput
        : [{ name: "Default", unitType: "PIECE" as const, unitValue: 1 }];
      const tooHigh = variantsToCreate.map((v) => priceAboveMrp(v, null)).find(Boolean);
      if (tooHigh) throw Object.assign(new Error(tooHigh), { statusCode: 400 });

      // An org's own product uses one of its listings (plan's free ones, then bought); master catalog products are free
      const product = await app.prisma.$transaction(async (tx) => {
        const created = await tx.product.create({
          data: {
            ...productData,
            organizationId,
            isDraft: draft ?? false,
            nutritionalInfo: nutritionalInfo as Prisma.InputJsonValue | undefined,
            translations: translations as Prisma.InputJsonValue | undefined,
            variants: {
              create: variantsToCreate,
            },
          },
          include: { subcategory: true, brand: true, variants: true },
        });
        if (organizationId) await chargeListing(tx, organizationId, created.id);
        return created;
      });

      if (organizationId) await listInStores(request, product, organizationId, requestedStoreIds, !draft);
      void translateNewProduct(app.prisma, product.id, app.log);

      const response: ApiResponse<typeof product> = { success: true, data: formatProductUnits(product) };
      return response;
    },
  );

  type VariantChange = NonNullable<UpdateProductInput["variants"]>[number];

  /**
   * Checks every variant change before anything is written: prices within the MRP, measured items keeping their
   * size, and ids that belong to this product. Returns the reason it can't be saved, or the items whose size changed.
   */
  async function checkVariants(productId: string, variants: VariantChange[]) {
    const ids = variants.flatMap((v) => (v.id ? [v.id] : []));
    const existing = await app.prisma.productVariant.findMany({ where: { id: { in: ids }, productId } });
    const byId = new Map(existing.map((v) => [v.id, v]));
    const resized: { id: string; before: Parameters<typeof redrawVariantSketch>[2] }[] = [];
    for (const { id, ...change } of variants) {
      const before = id ? byId.get(id) : null;
      if (id && !before) return { denied: `Variant ${id} not found on this product`, status: 404 as const };
      const tooHigh = priceAboveMrp(change, before ?? null);
      if (tooHigh) return { denied: tooHigh, status: 400 as const };
      if (!before?.shape) continue;
      if (NEEDED_ITEM_SIZES[before.shape].some((field) => change[field] === null)) return { denied: "An item's size can't be left empty", status: 400 as const };
      if (itemSizeChanged(before, change)) resized.push({ id: before.id, before: { ...before, shape: before.shape } });
    }
    return { resized };
  }

  async function writeVariants(tx: Prisma.TransactionClient, productId: string, variants: VariantChange[]) {
    for (const { id, ...change } of variants) {
      if (id) await tx.productVariant.update({ where: { id }, data: change as Prisma.ProductVariantUncheckedUpdateInput });
      else await tx.productVariant.create({ data: { ...change, productId } as Prisma.ProductVariantUncheckedCreateInput });
    }
  }

  // Update product (ownership-based auth)
  app.put<{ Params: { id: string } }>(
    "/:id",
    { preHandler: [authenticate, requirePermission(Permission.CATALOG_PRODUCTS)] },
    async (request, reply) => {
      const { nutritionalInfo, variants, translations, ...rest } = updateProductSchema.parse(request.body);
      const existing = await app.prisma.product.findUnique({ where: { id: request.params.id } });
      if (!existing) return reply.notFound("Product not found");

      const denied = editDenial(getOrgUser(request), existing);
      if (denied) return reply.forbidden(denied);
      await assertBrandUsable(app.prisma, rest.brandId, existing.organizationId);

      const data: Prisma.ProductUncheckedUpdateInput = {
        ...rest,
        ...(nutritionalInfo !== undefined && {
          nutritionalInfo: nutritionalInfo === null ? Prisma.DbNull : nutritionalInfo as Prisma.InputJsonValue,
        }),
        ...(translations !== undefined && {
          translations: translations === null ? Prisma.DbNull : translations as Prisma.InputJsonValue,
        }),
      };

      const checked = await checkVariants(request.params.id, variants ?? []);
      if ("denied" in checked) return checked.status === 404 ? reply.notFound(checked.denied) : reply.badRequest(checked.denied);

      await app.prisma.$transaction(async (tx) => {
        await tx.product.update({ where: { id: request.params.id }, data });
        await writeVariants(tx, request.params.id, variants ?? []);
        // A new master price reaches every store that follows it
        if (variants?.some((v) => v.sellingPrice != null)) {
          await syncFollowers(tx, Prisma.sql`SELECT id FROM product_variants WHERE product_id = ${request.params.id}`);
        }
      });
      // Sketches are redrawn once the new sizes are saved
      for (const { id, before } of checked.resized) await redrawVariantSketch(app.prisma, id, before);
      const product = await app.prisma.product.findUniqueOrThrow({ where: { id: request.params.id }, include: { subcategory: true, brand: true, variants: true } });

      const response: ApiResponse<typeof product> = { success: true, data: formatProductUnits(product) };
      return response;
    },
  );

  // Launch a draft: its store listings go live together
  app.post<{ Params: { id: string } }>(
    "/:id/launch",
    { preHandler: [authenticate, requirePermission(Permission.CATALOG_PRODUCTS)] },
    async (request, reply) => {
      const existing = await app.prisma.product.findUnique({ where: { id: request.params.id }, select: { organizationId: true, isDraft: true } });
      if (!existing) return reply.notFound("Product not found");
      const denied = editDenial(getOrgUser(request), existing);
      if (denied) return reply.forbidden(denied);
      if (!existing.isDraft) return reply.badRequest("This product is already live");
      const [product] = await app.prisma.$transaction([
        app.prisma.product.update({ where: { id: request.params.id }, data: { isDraft: false } }),
        app.prisma.storeProduct.updateMany({ where: { productId: request.params.id }, data: { isActive: true } }),
      ]);
      const response: ApiResponse<{ id: string; isDraft: boolean }> = { success: true, data: { id: product.id, isDraft: product.isDraft } };
      return response;
    },
  );

  // Delete product (ownership-based auth)
  app.delete<{ Params: { id: string } }>(
    "/:id",
    { preHandler: [authenticate, requirePermission(Permission.CATALOG_PRODUCTS)] },
    async (request, reply) => {
      const existing = await app.prisma.product.findUnique({ where: { id: request.params.id } });
      if (!existing) return reply.notFound("Product not found");

      const user = getOrgUser(request);

      // Ownership check
      if (existing.organizationId === null) {
        // Master product: only SUPER_ADMIN can delete
        if (user.role !== "SUPER_ADMIN") {
          return reply.forbidden("Only Super Admin can delete master catalog products");
        }
      } else {
        // Org product: only members of that org can delete
        if (user.role === "SUPER_ADMIN") {
          return reply.forbidden("Super Admin cannot delete org-specific products");
        }
        if (user.organizationId !== existing.organizationId) {
          return reply.forbidden("Access denied");
        }
      }

      await deleteProduct(app.prisma, existing.id);

      const response: ApiResponse<null> = { success: true, data: null };
      return response;
    },
  );
}
