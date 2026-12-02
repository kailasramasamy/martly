import type { FastifyInstance } from "fastify";
import { Prisma } from "../../../generated/prisma/client.js";
import { createStoreSchema, updateStoreSchema, storeProductSearchQuerySchema, storeResolveQuerySchema, assignStoreProductSchema, assignStoreStaffSchema } from "@martly/shared/schemas";
import type { ApiResponse, CategoryFacets, PaginatedResponse, StoreResolution } from "@martly/shared/types";
import { authenticate, authenticateOptional } from "../../middleware/auth.js";
import { requirePermission, requireRole } from "../../middleware/authorize.js";
import { Permission } from "@martly/shared/constants";
import { requireOrgContext, orgScopedStoreFilter, getOrgUser, getOrgStoreIds, verifyStoreOrgAccess } from "../../middleware/org-scope.js";
import { storeVariant } from "../../services/units.js";
import { setByHand } from "../../services/master-price.js";
import { reviewSummaries, withAllSizes, withReviews } from "../../services/store-feed.js";
import { searchStoreProducts } from "../../services/store-search.js";
import { storeListingPage, type ListingQuery } from "../../services/store-listing-page.js";
import { coPurchasedProducts } from "../../services/co-purchase.js";
import { storeSubstitutes } from "../../services/substitutes.js";
import { getStoreDiscoveryInfo } from "../../services/store-discovery.js";
import { catalogCoverage, type CatalogCoverage } from "../../services/catalog-coverage.js";
import { recordOpeningStock } from "../../services/stock-ledger.js";
import { notifyStoreStatusChange, notifyTeamMember } from "../../services/notify/team-alerts.js";
import { categoryFacets } from "../../services/category-browse.js";
import { storeWrite, townFields, townSelect } from "../../services/towns.js";
import { hidesTemplateStores, liveStoreWhere, nearbyStores, resolveStore, type CustomerStore } from "../../services/store-resolve.js";
import { refreshStoreBrands } from "../../services/store-brand-names.js";

/** Shoppers and guests see only live stores; staff see whatever their org access allows */
// A shopper's store page: never template stores or ones still being set up; suspended and closed ones stay reachable
// from old orders and links, though the store list (picking a store) shows live ones only
const visibleToViewer = (store: { status: string; organization: { isTemplate: boolean } }, user: { role: string }) =>
  !hidesTemplateStores(user) || (store.status !== "PENDING" && !store.organization.isTemplate);

export async function storeRoutes(app: FastifyInstance) {
  /**
   * A store in an organisation that has never been live launches through onboarding (readiness checks, launch date,
   * its included plan), whatever status it passes through; an owner's later stores, and any store for Super Admin
   * (template stores, stores made from the Stores page), can be switched on here
   */
  async function mayGoLive(store: { id: string; status: string; launchedAt: Date | null; organizationId: string }, role: string) {
    if (role === "SUPER_ADMIN" || store.status === "ACTIVE" || store.launchedAt) return true;
    const live = await app.prisma.store.count({
      where: { organizationId: store.organizationId, id: { not: store.id }, OR: [{ status: "ACTIVE" }, { launchedAt: { not: null } }] },
    });
    return live > 0;
  }

  // List stores (scoped to user's org; shoppers and guests see live stores only)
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
      Object.assign(where, liveStoreWhere);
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
    if (!result || !visibleToViewer(result, getOrgUser(request))) return reply.notFound("Store not found");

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
      if (body.status === "ACTIVE" && !(await mayGoLive(existing, getOrgUser(request).role))) return reply.badRequest("Launch the store from onboarding");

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

      const { variantId, price, stock } = assignStoreProductSchema.parse(request.body);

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
        await recordOpeningStock(tx, [created], getOrgUser(request).sub);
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
    const query = request.query as ListingQuery;
    const { page = 1, pageSize = 200, q } = query;

    const store = await app.prisma.store.findUnique({ where: { id: request.params.id }, include: { organization: { select: { isTemplate: true } } } });
    if (!store || !visibleToViewer(store, getOrgUser(request))) return reply.notFound("Store not found");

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

    const { data, total } = await storeListingPage(app.prisma, store, query);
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
      const store = await app.prisma.store.findUnique({ where: { id: request.params.id }, select: { id: true, status: true, organization: { select: { isTemplate: true } } } });
      if (!store || !visibleToViewer(store, getOrgUser(request))) return reply.notFound("Store not found");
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
      const store = await app.prisma.store.findUnique({ where: { id: storeId }, include: { organization: { select: { isTemplate: true } } } });
      if (!store || !visibleToViewer(store, getOrgUser(request))) return reply.notFound("Store not found");

      const data = await storeSubstitutes(app.prisma, storeId, productId);
      if (!data) return reply.notFound("Product not found in this store");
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

      const store = await app.prisma.store.findUnique({ where: { id: storeId }, include: { organization: { select: { isTemplate: true } } } });
      if (!store || !visibleToViewer(store, getOrgUser(request))) return reply.notFound("Store not found");

      const coProductIds = await coPurchasedProducts(app.prisma, storeId, productIds, excludeIds, limit);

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

      const { userId, role } = assignStoreStaffSchema.parse(request.body);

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
      // Only an owner (or Super Admin) makes someone an owner; "Manage team" alone doesn't
      if (assignRole === "ORG_ADMIN" && !["SUPER_ADMIN", "ORG_ADMIN"].includes(getOrgUser(request).role)) {
        return reply.forbidden("Only an owner can add another owner");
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
