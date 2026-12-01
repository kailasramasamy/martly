import type { FastifyInstance } from "fastify";
import { userListQuerySchema } from "@martly/shared/schemas";
import type { ApiResponse, PaginatedResponse } from "@martly/shared/types";
import type { Prisma } from "../../../generated/prisma/client.js";
import { authenticate } from "../../middleware/auth.js";
import { requirePermission } from "../../middleware/authorize.js";
import { Permission, type UserRole } from "@martly/shared/constants";
import { memberPermissionRoutes } from "./permissions.js";
import { userEditRoutes } from "./edit.js";
import { getOrgUser } from "../../middleware/org-scope.js";
import type { JwtUser } from "../../types/jwt.js";

type Db = FastifyInstance["prisma"];

/** A list row; for an organization, only its own stores and orders */
const listSelect = (organizationId: string | undefined) => {
  const org = organizationId ? { store: { organizationId } } : {};
  return {
    id: true, email: true, name: true, phone: true, role: true, createdAt: true, updatedAt: true,
    userStores: {
      where: org,
      select: { store: { select: { id: true, name: true, organization: { select: { id: true, name: true } } } } },
    },
    _count: { select: { orders: { where: org } } },
  } satisfies Prisma.UserSelect;
};

/**
 * Who the caller may list: a SUPER_ADMIN sees everyone but shoppers (unless asked for a role); anyone else sees their
 * organization's team, or with role CUSTOMER the shoppers who ordered from it. Null when the caller has no organization.
 */
async function listScope(prisma: Db, user: JwtUser, role: UserRole | undefined): Promise<Prisma.UserWhereInput | null> {
  if (user.role === "SUPER_ADMIN") return { role: role ?? { not: "CUSTOMER" } };
  const organizationId = user.organizationId;
  if (!organizationId) return null;
  if (role === "CUSTOMER") {
    const orders = await prisma.order.findMany({ where: { store: { organizationId } }, select: { userId: true }, distinct: ["userId"] });
    return { id: { in: orders.map((o) => o.userId) }, role: "CUSTOMER" };
  }
  const members = await prisma.userStore.findMany({ where: { store: { organizationId } }, select: { userId: true }, distinct: ["userId"] });
  return { id: { in: members.map((m) => m.userId) }, role: role ?? { not: "SUPER_ADMIN" } };
}

/** Whether a non-super-admin's organization may see this user: a member of it, or a shopper who ordered from it */
async function orgCanSee(prisma: Db, userId: string, organizationId: string) {
  const [member, ordered] = await Promise.all([
    prisma.userStore.findFirst({ where: { userId, store: { organizationId } }, select: { id: true } }),
    prisma.order.findFirst({ where: { userId, store: { organizationId } }, select: { id: true } }),
  ]);
  return Boolean(member || ordered);
}

/**
 * One user as the caller's organization knows them: its own orders and reviews, the saved addresses its orders went
 * to, and its own stores. A SUPER_ADMIN sees everything, the referral code included.
 */
async function userDetail(prisma: Db, id: string, organizationId: string | undefined) {
  const org = organizationId ? { store: { organizationId } } : {};
  const target = await prisma.user.findFirst({
    where: { id, deletedAt: null },
    select: {
      id: true, email: true, name: true, phone: true, role: true, referralCode: true, createdAt: true, updatedAt: true,
      _count: { select: { orders: { where: org }, reviews: { where: org } } },
      addresses: { select: { id: true, label: true, address: true, isDefault: true }, orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }] },
      userStores: { where: org, select: { store: { select: { id: true, name: true, organizationId: true } } } },
    },
  });
  if (!target || !organizationId) return target;
  // The referral code is the shopper's across all of Martly, not this organization's to see
  const delivered = await prisma.order.findMany({
    where: { userId: id, ...org, deliveryAddress: { not: null } },
    select: { deliveryAddress: true },
    distinct: ["deliveryAddress"],
  });
  const used = new Set(delivered.map((o) => o.deliveryAddress));
  return { ...target, referralCode: null, addresses: target.addresses.filter((a) => used.has(a.address)) };
}

export async function userRoutes(app: FastifyInstance) {
  await app.register(memberPermissionRoutes);
  await app.register(userEditRoutes);
  const preHandler = [authenticate, requirePermission(Permission.TEAM_MANAGE)];

  app.get("/", { preHandler }, async (request) => {
    const { page, pageSize, q, role } = userListQuerySchema.parse(request.query);
    const user = getOrgUser(request);
    const scope = await listScope(app.prisma, user, role);
    if (!scope) return { success: true, data: [], meta: { total: 0, page: 1, pageSize, totalPages: 0 } };

    const search = q ? { OR: [{ name: { contains: q, mode: "insensitive" as const } }, { email: { contains: q, mode: "insensitive" as const } }] } : {};
    const where: Prisma.UserWhereInput = { ...scope, ...search, deletedAt: null };
    const [users, total] = await Promise.all([
      app.prisma.user.findMany({ where, skip: (page - 1) * pageSize, take: pageSize, orderBy: [{ createdAt: "desc" }, { id: "asc" }], select: listSelect(user.role === "SUPER_ADMIN" ? undefined : user.organizationId) }),
      app.prisma.user.count({ where }),
    ]);
    const response: PaginatedResponse<(typeof users)[0]> = {
      success: true,
      data: users,
      meta: { total, page, pageSize, totalPages: Math.ceil(total / pageSize) },
    };
    return response;
  });

  app.get<{ Params: { id: string } }>("/:id", { preHandler }, async (request, reply) => {
    const user = getOrgUser(request);
    const scoped = user.role !== "SUPER_ADMIN";
    if (scoped && !user.organizationId) return reply.badRequest("Select an organization first");
    if (scoped && !(await orgCanSee(app.prisma, request.params.id, user.organizationId!))) return reply.notFound("User not found");

    const target = await userDetail(app.prisma, request.params.id, scoped ? user.organizationId : undefined);
    if (!target) return reply.notFound("User not found");
    const response: ApiResponse<typeof target> = { success: true, data: target };
    return response;
  });
}
