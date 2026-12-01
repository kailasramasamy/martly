import type { FastifyInstance } from "fastify";
import { createLoyaltyConfigSchema, updateLoyaltyConfigSchema, loyaltyAdjustmentSchema } from "@martly/shared/schemas";
import type { ApiResponse, PaginatedResponse } from "@martly/shared/types";
import { authenticate } from "../../middleware/auth.js";
import { requirePermission, requireRole } from "../../middleware/authorize.js";
import { Permission } from "@martly/shared/constants";
import { getOrgStoreIds, getOrgUser, requireOrgContext } from "../../middleware/org-scope.js";
import { lockLoyaltyPoints } from "../../services/order-guards.js";
import type { Prisma } from "../../../generated/prisma/client.js";
import { sendLoyaltyNotification } from "../../services/notification.js";

export async function loyaltyRoutes(app: FastifyInstance) {
  // GET /loyalty?storeId=X — Customer: balance, config, transactions (org resolved from storeId)
  app.get("/", { preHandler: [authenticate] }, async (request, reply) => {
    const user = getOrgUser(request);
    const { storeId } = request.query as { storeId?: string };

    if (!storeId) {
      return reply.badRequest("storeId query parameter is required");
    }

    // Resolve org from store
    const store = await app.prisma.store.findUnique({
      where: { id: storeId },
      select: { organizationId: true },
    });
    if (!store) return reply.notFound("Store not found");

    const organizationId = store.organizationId;

    const [config, balance, transactions] = await Promise.all([
      app.prisma.loyaltyConfig.findUnique({ where: { organizationId } }),
      app.prisma.loyaltyBalance.findUnique({
        where: { userId_organizationId: { userId: user.sub, organizationId } },
      }),
      app.prisma.loyaltyTransaction.findMany({
        where: { userId: user.sub, organizationId },
        orderBy: { createdAt: "desc" },
        take: 50,
        select: {
          id: true,
          type: true,
          points: true,
          balanceAfter: true,
          description: true,
          orderId: true,
          createdAt: true,
        },
      }),
    ]);

    const response: ApiResponse<{
      config: { isEnabled: boolean; earnRate: number; minRedeemPoints: number; maxRedeemPercentage: number } | null;
      balance: { points: number; totalEarned: number; totalRedeemed: number };
      transactions: typeof transactions;
    }> = {
      success: true,
      data: {
        config: config ? {
          isEnabled: config.isEnabled,
          earnRate: config.earnRate,
          minRedeemPoints: config.minRedeemPoints,
          maxRedeemPercentage: config.maxRedeemPercentage,
        } : null,
        balance: {
          points: balance?.points ?? 0,
          totalEarned: balance?.totalEarned ?? 0,
          totalRedeemed: balance?.totalRedeemed ?? 0,
        },
        transactions,
      },
    };
    return response;
  });

  // GET /loyalty/config — Admin: get org's loyalty config
  app.get(
    "/config",
    { preHandler: [authenticate, requirePermission(Permission.MARKETING_MANAGE), requireOrgContext] },
    async (request, reply) => {
      const user = getOrgUser(request);
      if (!user.organizationId && user.role !== "SUPER_ADMIN") {
        return reply.forbidden("Organization context required");
      }

      // For SUPER_ADMIN without org context, require organizationId query param
      let orgId = user.organizationId;
      if (!orgId) {
        const { organizationId } = request.query as { organizationId?: string };
        if (!organizationId) return reply.badRequest("organizationId required");
        orgId = organizationId;
      }

      const config = await app.prisma.loyaltyConfig.findUnique({
        where: { organizationId: orgId },
      });

      const response: ApiResponse<typeof config> = {
        success: true,
        data: config ?? null as any,
      };
      return response;
    },
  );

  // PUT /loyalty/config — Admin: create/update org's loyalty config (upsert)
  // Org-wide settings: owners and Martly only, not staff limited to some stores
  app.put(
    "/config",
    { preHandler: [authenticate, requireRole("ORG_ADMIN", "SUPER_ADMIN"), requirePermission(Permission.MARKETING_MANAGE), requireOrgContext] },
    async (request, reply) => {
      const user = getOrgUser(request);
      let orgId = user.organizationId;
      if (!orgId) {
        const { organizationId } = request.query as { organizationId?: string };
        if (!organizationId) return reply.badRequest("organizationId required");
        orgId = organizationId;
      }

      const body = createLoyaltyConfigSchema.parse(request.body);

      const config = await app.prisma.loyaltyConfig.upsert({
        where: { organizationId: orgId },
        create: {
          organizationId: orgId,
          isEnabled: body.isEnabled,
          earnRate: body.earnRate,
          minRedeemPoints: body.minRedeemPoints,
          maxRedeemPercentage: body.maxRedeemPercentage,
          reviewRewardPoints: body.reviewRewardPoints ?? 0,
        },
        update: {
          isEnabled: body.isEnabled,
          earnRate: body.earnRate,
          minRedeemPoints: body.minRedeemPoints,
          maxRedeemPercentage: body.maxRedeemPercentage,
          reviewRewardPoints: body.reviewRewardPoints,
        },
      });

      const response: ApiResponse<typeof config> = { success: true, data: config };
      return response;
    },
  );

  // GET /loyalty/customers — Admin: paginated customer loyalty list
  app.get(
    "/customers",
    { preHandler: [authenticate, requirePermission(Permission.MARKETING_MANAGE), requireOrgContext] },
    async (request) => {
      const user = getOrgUser(request);
      const { page = 1, pageSize = 20, q } = request.query as {
        page?: number; pageSize?: number; q?: string;
      };
      const skip = (Number(page) - 1) * Number(pageSize);

      let orgId = user.organizationId;
      if (!orgId) {
        const { organizationId } = request.query as { organizationId?: string };
        orgId = organizationId;
      }

      const where: Record<string, unknown> = {};
      if (orgId) where.organizationId = orgId;

      if (q) {
        where.user = {
          OR: [
            { name: { contains: q, mode: "insensitive" } },
            { email: { contains: q, mode: "insensitive" } },
          ],
        };
      }

      const [balances, total] = await Promise.all([
        app.prisma.loyaltyBalance.findMany({
          where,
          skip,
          take: Number(pageSize),
          orderBy: [{ points: "desc" }, { id: "asc" }],
          include: {
            user: { select: { id: true, name: true, email: true, phone: true } },
          },
        }),
        app.prisma.loyaltyBalance.count({ where }),
      ]);

      const response: PaginatedResponse<(typeof balances)[0]> = {
        success: true,
        data: balances,
        meta: {
          total,
          page: Number(page),
          pageSize: Number(pageSize),
          totalPages: Math.ceil(total / Number(pageSize)),
        },
      };
      return response;
    },
  );

  // GET /loyalty/customers/:userId — Admin: customer detail with transactions
  app.get<{ Params: { userId: string } }>(
    "/customers/:userId",
    { preHandler: [authenticate, requirePermission(Permission.MARKETING_MANAGE), requireOrgContext] },
    async (request, reply) => {
      const user = getOrgUser(request);
      let orgId = user.organizationId;
      if (!orgId) {
        const { organizationId } = request.query as { organizationId?: string };
        orgId = organizationId;
      }
      if (!orgId) return reply.badRequest("organizationId required");

      const [balance, transactions] = await Promise.all([
        app.prisma.loyaltyBalance.findUnique({
          where: {
            userId_organizationId: {
              userId: request.params.userId,
              organizationId: orgId,
            },
          },
          include: {
            user: { select: { id: true, name: true, email: true, phone: true } },
          },
        }),
        app.prisma.loyaltyTransaction.findMany({
          where: { userId: request.params.userId, organizationId: orgId },
          orderBy: { createdAt: "desc" },
          take: 100,
        }),
      ]);

      const response: ApiResponse<{ balance: typeof balance; transactions: typeof transactions }> = {
        success: true,
        data: { balance, transactions },
      };
      return response;
    },
  );

  // POST /loyalty/adjust — Admin: manual point adjustment
  app.post(
    "/adjust",
    { preHandler: [authenticate, requirePermission(Permission.MARKETING_MANAGE), requireOrgContext] },
    async (request, reply) => {
      const admin = getOrgUser(request);
      let orgId = admin.organizationId;
      if (!orgId) {
        const { organizationId } = request.query as { organizationId?: string };
        orgId = organizationId;
      }
      if (!orgId) return reply.badRequest("organizationId required");

      const body = loyaltyAdjustmentSchema.parse(request.body);

      // Staff limited to some stores adjust only their own customers; owners any customer of the organization
      const storeIds = STORE_LEVEL.has(getOrgUser(request).role) ? await getOrgStoreIds(request, app.prisma) : undefined;
      const result = await app.prisma.$transaction((tx) => adjustPoints(tx, { ...body, organizationId: orgId!, storeIds }));

      // Fire-and-forget: loyalty notification
      sendLoyaltyNotification(
        app.fcm, app.prisma, body.userId,
        "ADJUST",
        body.points,
        body.description,
      );

      const response: ApiResponse<typeof result> = { success: true, data: result };
      return response;
    },
  );
}

const STORE_LEVEL = new Set(["STORE_MANAGER", "STAFF", "RIDER"]);

type Adjustment = { userId: string; organizationId: string; points: number; description: string; storeIds?: string[] };

/** Adds or takes points under the balance's row lock, so a parallel checkout or adjustment can't take it below 0 */
async function adjustPoints(tx: Prisma.TransactionClient, a: Adjustment) {
  const key = { userId_organizationId: { userId: a.userId, organizationId: a.organizationId } };
  const [ordered, holds] = await Promise.all([
    tx.order.findFirst({
      where: { userId: a.userId, store: { organizationId: a.organizationId }, ...(a.storeIds ? { storeId: { in: a.storeIds } } : {}) },
      select: { id: true },
    }),
    // Owners can also adjust anyone already holding points; staff of some stores only their stores' customers
    a.storeIds ? null : tx.loyaltyBalance.findUnique({ where: key, select: { id: true } }),
  ]);
  if (!ordered && !holds) throw Object.assign(new Error("Customer has no orders at your stores"), { statusCode: 404 });
  // The row exists before it's locked, so two first-time adjustments queue on it instead of both creating it
  await tx.loyaltyBalance.upsert({ where: key, create: { ...key.userId_organizationId, points: 0, totalEarned: 0, totalRedeemed: 0 }, update: {} });
  const current = (await lockLoyaltyPoints(tx, a.userId, a.organizationId)) ?? 0;
  if (current + a.points < 0) throw Object.assign(new Error("Adjustment would result in negative balance"), { statusCode: 400 });
  const balance = await tx.loyaltyBalance.update({
    where: key, data: { points: { increment: a.points }, ...(a.points > 0 ? { totalEarned: { increment: a.points } } : {}) },
  });
  const transaction = await tx.loyaltyTransaction.create({
    data: { userId: a.userId, organizationId: a.organizationId, type: "ADJUSTMENT", points: a.points, balanceAfter: balance.points, description: a.description },
  });
  return { balance, transaction };
}
