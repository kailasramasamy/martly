import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import bcrypt from "bcryptjs";
import { createUserSchema, isReservedEmail, updateUserSchema } from "@martly/shared/schemas";
import type { ApiResponse } from "@martly/shared/types";
import { Permission } from "@martly/shared/constants";
import { authenticate } from "../../middleware/auth.js";
import { requirePermission } from "../../middleware/authorize.js";
import { getOrgUser } from "../../middleware/org-scope.js";
import { pruneAddOns } from "../../services/permissions.js";
import { deleteAccount } from "../../services/account-deletion.js";
import { removeFromOrg } from "../../services/team-removal.js";
import { notifyTeamMember } from "../../services/notify/team-alerts.js";

type Db = FastifyInstance["prisma"];
type Target = { id: string; role: string; email: string };

const ORG_ADMIN_ROLES = ["STORE_MANAGER", "STAFF", "RIDER"];
const userSelect = { id: true, email: true, name: true, phone: true, role: true, createdAt: true, updatedAt: true };

/** An ORG_ADMIN may only act on non-admin members of their own organization. Returns the denial reason. */
async function memberDenial(prisma: Db, target: Target, organizationId: string | undefined) {
  if (target.role === "SUPER_ADMIN" || target.role === "ORG_ADMIN") return "Cannot modify admin users";
  if (!organizationId) return "Select an organization first";
  const inOrg = await prisma.userStore.findFirst({ where: { userId: target.id, store: { organizationId } } });
  return inOrg ? null : "Access denied";
}

/** Editing changes the person's one account, so it's also out of reach when they work for another organization too */
async function orgAdminDenial(prisma: Db, target: Target, organizationId: string | undefined) {
  const denied = await memberDenial(prisma, target, organizationId);
  if (denied) return denied;
  const elsewhere = await prisma.userStore.findFirst({ where: { userId: target.id, store: { organizationId: { not: organizationId } } } });
  return elsewhere ? "This user also works for another organization" : null;
}

const PHONE_BY_OTP = "Team members add their own number by OTP in the app";

/** Why the caller may not make this edit, or null; a SUPER_ADMIN may make any */
async function updateDenial(prisma: Db, request: FastifyRequest, target: Target, change: { role?: string; newEmail?: string; password?: string }) {
  const user = getOrgUser(request);
  if (user.role !== "ORG_ADMIN") return null;
  const denied = await orgAdminDenial(prisma, target, user.organizationId);
  if (denied) return denied;
  if (change.role && !ORG_ADMIN_ROLES.includes(change.role)) return "Org Admin can only assign Store Manager, Staff, or Rider roles";
  if (change.newEmail || change.password) return "Only Super Admin can change email or password";
  return null;
}

async function updateUser(app: FastifyInstance, request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
  const { name, role, email, password, phone } = updateUserSchema.parse(request.body);
  const target = await app.prisma.user.findFirst({ where: { id: request.params.id, deletedAt: null } });
  if (!target) return reply.notFound("User not found");
  const newEmail = email !== undefined && email !== target.email ? email : undefined;

  const denied = await updateDenial(app.prisma, request, target, { role, newEmail, password });
  if (denied) return reply.forbidden(denied);
  if (phone !== undefined && (phone || null) !== target.phone) return reply.badRequest(PHONE_BY_OTP);
  if (newEmail && isReservedEmail(newEmail)) return reply.badRequest("Use a real email address");
  if (newEmail && (await app.prisma.user.findUnique({ where: { email: newEmail } }))) {
    return reply.conflict("A user with this email already exists");
  }

  const updated = await app.prisma.user.update({
    where: { id: target.id },
    data: { name, role, email: newEmail, ...(password ? { passwordHash: await bcrypt.hash(password, 10) } : {}) },
    select: userSelect,
  });
  if (role !== undefined && role !== target.role) {
    await pruneAddOns(app.prisma, updated.id, updated.role);
    void notifyTeamMember(app.fcm, app.prisma, updated.id, getOrgUser(request).sub, { kind: "role", role: updated.role });
  }
  const response: ApiResponse<typeof updated> = { success: true, data: updated };
  return response;
}

/**
 * An ORG_ADMIN removes a member from their organization only: the person's own account (shopping, wallet) stays.
 * That touches only this organization, so it works on someone who also works elsewhere.
 * A SUPER_ADMIN deletes the account: personal data goes, order records are kept without it.
 */
async function deleteUser(app: FastifyInstance, request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
  const target = await app.prisma.user.findFirst({ where: { id: request.params.id, deletedAt: null } });
  if (!target) return reply.notFound("User not found");
  const user = getOrgUser(request);
  if (target.id === user.sub) return reply.badRequest("You can't delete your own account here");
  if (user.role === "SUPER_ADMIN") {
    await deleteAccount(app.prisma, target.id, true);
  } else {
    const denied = user.role === "ORG_ADMIN" ? await memberDenial(app.prisma, target, user.organizationId) : "Only an owner can remove team members";
    if (denied) return reply.forbidden(denied);
    const storeIds = await removeFromOrg(app.prisma, target.id, user.organizationId!);
    if (storeIds[0]) void notifyTeamMember(app.fcm, app.prisma, target.id, user.sub, { kind: "removed", storeId: storeIds[0] });
  }
  const response: ApiResponse<null> = { success: true, data: null };
  return response;
}

/** Creating, editing and removing users. A phone is an OTP login, so it is never set here: members add their own by OTP. */
export async function userEditRoutes(app: FastifyInstance) {
  const preHandler = [authenticate, requirePermission(Permission.TEAM_MANAGE)];

  app.post("/", { preHandler }, async (request, reply) => {
    const body = createUserSchema.parse(request.body);
    if (body.phone) return reply.badRequest(PHONE_BY_OTP);
    if (getOrgUser(request).role === "ORG_ADMIN" && !ORG_ADMIN_ROLES.includes(body.role)) {
      return reply.forbidden("Org Admin can only create Store Manager, Staff, or Rider users");
    }
    const existing = await app.prisma.user.findUnique({ where: { email: body.email } });
    if (existing) return reply.conflict("A user with this email already exists");

    const newUser = await app.prisma.user.create({
      data: { email: body.email, name: body.name, passwordHash: await bcrypt.hash(body.password, 10), role: body.role },
      select: userSelect,
    });
    const response: ApiResponse<typeof newUser> = { success: true, data: newUser };
    return response;
  });

  app.put<{ Params: { id: string } }>("/:id", { preHandler }, (request, reply) => updateUser(app, request, reply));
  app.delete<{ Params: { id: string } }>("/:id", { preHandler }, (request, reply) => deleteUser(app, request, reply));
}
