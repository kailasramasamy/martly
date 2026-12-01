import type { FastifyInstance } from "fastify";
import { correctCountLineSchema, requestRecountSchema, reviewStockCountSchema } from "@martly/shared/schemas";
import { getOrgUser } from "../../middleware/org-scope.js";
import { approveCount, correctLine, rejectCount, requestRecount } from "../../services/stock-count-review.js";
import { notifyCountReviewed } from "../../services/notify/stock-alerts.js";
import { approvers, countAccess, guarded } from "./count-access.js";

/** The approver's side of a count: approve, reject, send lines back for recount, or correct a line */
export async function stockCountReviewRoutes(app: FastifyInstance) {
  const { ownCount, respond } = countAccess(app);

  app.post<{ Params: { id: string } }>("/counts/:id/approve", { preHandler: approvers }, async (request, reply) => {
    const { note } = reviewStockCountSchema.parse(request.body ?? {});
    const count = await ownCount(request, reply);
    if (!count) return;
    const { sub } = getOrgUser(request);
    await approveCount(app.prisma, count.id, sub, note);
    void notifyCountReviewed(app.fcm, app.prisma, count.id, "approved", sub);
    return respond(count.id, request);
  });

  app.post<{ Params: { id: string } }>("/counts/:id/reject", { preHandler: approvers }, async (request, reply) => {
    const { note } = reviewStockCountSchema.parse(request.body ?? {});
    const count = await ownCount(request, reply);
    if (!count) return;
    const { sub } = getOrgUser(request);
    if (!(await guarded(reply, () => rejectCount(app.prisma, count.id, sub, note)))) return;
    void notifyCountReviewed(app.fcm, app.prisma, count.id, "rejected", sub);
    return respond(count.id, request);
  });

  // Send chosen lines back to the counter; the rest can be applied to stock straight away
  app.post<{ Params: { id: string } }>("/counts/:id/recount", { preHandler: approvers }, async (request, reply) => {
    const body = requestRecountSchema.parse(request.body);
    const count = await ownCount(request, reply);
    if (!count) return;
    const { sub } = getOrgUser(request);
    if (!(await guarded(reply, () => requestRecount(app.prisma, count.id, body, sub)))) return;
    void notifyCountReviewed(app.fcm, app.prisma, count.id, "recount", sub);
    return respond(count.id, request);
  });

  app.put<{ Params: { id: string; storeProductId: string } }>("/counts/:id/lines/:storeProductId/correct", { preHandler: approvers }, async (request, reply) => {
    const { countedQty, reason } = correctCountLineSchema.parse(request.body);
    const count = await ownCount(request, reply);
    if (!count) return;
    const step = () => correctLine(app.prisma, count.id, request.params.storeProductId, countedQty, reason, getOrgUser(request).sub);
    if (!(await guarded(reply, step))) return;
    return respond(count.id, request);
  });
}
