import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { Permission } from "@martly/shared/constants";
import { hasPermission } from "@martly/shared/permissions";
import type { ApiResponse } from "@martly/shared/types";
import { authenticate } from "../../middleware/auth.js";
import { requirePermission } from "../../middleware/authorize.js";
import { getOrgUser, verifyStoreOrgAccess } from "../../middleware/org-scope.js";
import { CountReviewError } from "../../services/stock-count-review.js";
import { countDetail } from "./count-view.js";

export const counters = [authenticate, requirePermission(Permission.STOCK_COUNT, Permission.STOCK_APPROVE)];
export const approvers = [authenticate, requirePermission(Permission.STOCK_APPROVE)];

export const canApprove = (request: FastifyRequest) => {
  const user = getOrgUser(request);
  return user.role === "SUPER_ADMIN" || hasPermission(user.permissions, Permission.STOCK_APPROVE);
};

/** Runs a count step, turning its rule violations into 400s */
export async function guarded(reply: FastifyReply, step: () => Promise<void>) {
  try {
    await step();
    return true;
  } catch (err) {
    if (!(err instanceof CountReviewError)) throw err;
    reply.badRequest(err.message);
    return false;
  }
}

/** Loading a count the caller may work on, and the count as this caller may see it */
export function countAccess(app: FastifyInstance) {
  async function ownCount(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
    const count = await app.prisma.stockCount.findUnique({ where: { id: request.params.id } });
    if (!count) return void reply.notFound("Stock count not found");
    if (!(await verifyStoreOrgAccess(request, app.prisma, count.storeId))) return void reply.forbidden("Access denied");
    return count;
  }

  async function respond(id: string, request: FastifyRequest) {
    const response: ApiResponse<Awaited<ReturnType<typeof countDetail>>> = {
      success: true,
      data: await countDetail(app.prisma, id, canApprove(request)),
    };
    return response;
  }

  return { ownCount, respond };
}
