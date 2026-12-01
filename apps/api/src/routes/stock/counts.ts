import type { FastifyInstance } from "fastify";
import { saveStockCountLinesSchema } from "@martly/shared/schemas";
import type { ApiResponse } from "@martly/shared/types";
import { getOrgUser } from "../../middleware/org-scope.js";
import { discardCount, saveLines, submitCount } from "../../services/stock-count-review.js";
import { notifyCountSubmitted } from "../../services/notify/stock-alerts.js";
import { canApprove, countAccess, counters, guarded } from "./count-access.js";
import { stockCountListRoutes } from "./count-list.js";
import { stockCountReviewRoutes } from "./count-review.js";

/** Blind shelf counts: counters record what's on the shelf, an approver applies the differences as COUNT movements */
export async function stockCountRoutes(app: FastifyInstance) {
  await app.register(stockCountListRoutes);
  await app.register(stockCountReviewRoutes);
  const { ownCount, respond } = countAccess(app);

  app.put<{ Params: { id: string } }>("/counts/:id/lines", { preHandler: counters }, async (request, reply) => {
    const { lines } = saveStockCountLinesSchema.parse(request.body);
    const count = await ownCount(request, reply);
    if (!count) return;
    const ids = lines.map((l) => l.storeProductId);
    const valid = await app.prisma.storeProduct.count({
      where: { id: { in: ids }, storeId: count.storeId, product: { subcategoryId: count.subcategoryId } },
    });
    if (valid !== new Set(ids).size) return reply.badRequest("Every product must be in this count's store and aisle");
    if (!(await guarded(reply, () => saveLines(app.prisma, count.id, lines)))) return;
    return respond(count.id, request);
  });

  app.post<{ Params: { id: string } }>("/counts/:id/submit", { preHandler: counters }, async (request, reply) => {
    const count = await ownCount(request, reply);
    if (!count) return;
    const { sub } = getOrgUser(request);
    // A counter who may approve doesn't need a second person
    const approve = canApprove(request);
    if (!(await guarded(reply, () => submitCount(app.prisma, count.id, sub, approve)))) return;
    if (!approve) void notifyCountSubmitted(app.fcm, app.prisma, count.id, sub);
    return respond(count.id, request);
  });

  app.delete<{ Params: { id: string } }>("/counts/:id", { preHandler: counters }, async (request, reply) => {
    const count = await ownCount(request, reply);
    if (!count) return;
    await discardCount(app.prisma, count.id);
    const response: ApiResponse<null> = { success: true, data: null };
    return response;
  });
}
