import type { FastifyInstance } from "fastify";
import { createStockCountSchema, stockCountListQuerySchema } from "@martly/shared/schemas";
import type { PaginatedResponse } from "@martly/shared/types";
import { getOrgStoreIds, getOrgUser, verifyStoreOrgAccess } from "../../middleware/org-scope.js";
import { startCount } from "../../services/stock-count-review.js";
import { countAccess, counters } from "./count-access.js";

/** Listing, starting and opening counts */
export async function stockCountListRoutes(app: FastifyInstance) {
  const { ownCount, respond } = countAccess(app);

  app.get("/counts", { preHandler: counters }, async (request, reply) => {
    const query = stockCountListQuerySchema.parse(request.query);
    if (query.storeId && !(await verifyStoreOrgAccess(request, app.prisma, query.storeId))) return reply.forbidden("Access denied");
    const scope = await getOrgStoreIds(request, app.prisma);
    const where = {
      ...(query.storeId ? { storeId: query.storeId } : scope ? { storeId: { in: scope } } : {}),
      ...(query.status ? { status: query.status } : {}),
    };
    const [rows, total] = await Promise.all([
      app.prisma.stockCount.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        include: {
          store: { select: { id: true, name: true } },
          subcategory: { select: { id: true, name: true } },
          createdBy: { select: { id: true, name: true } },
          _count: { select: { lines: true } },
        },
      }),
      app.prisma.stockCount.count({ where }),
    ]);
    const response: PaginatedResponse<(typeof rows)[0]> = {
      success: true,
      data: rows,
      meta: { total, page: query.page, pageSize: query.pageSize, totalPages: Math.ceil(total / query.pageSize) },
    };
    return response;
  });

  app.post("/counts", { preHandler: counters }, async (request, reply) => {
    const body = createStockCountSchema.parse(request.body);
    const store = await app.prisma.store.findUnique({ where: { id: body.storeId }, select: { organizationId: true } });
    if (!store || !(await verifyStoreOrgAccess(request, app.prisma, body.storeId))) return reply.forbidden("Access denied");
    const count = await startCount(app.prisma, { ...body, organizationId: store.organizationId, createdById: getOrgUser(request).sub });
    return respond(count.id, request);
  });

  app.get<{ Params: { id: string } }>("/counts/:id", { preHandler: counters }, async (request, reply) => {
    const count = await ownCount(request, reply);
    if (!count) return;
    return respond(count.id, request);
  });
}
