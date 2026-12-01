import type { FastifyBaseLogger, FastifyInstance } from "fastify";
import bcrypt from "bcryptjs";
import { loginSchema, registerSchema, selectOrgSchema, updateProfileSchema, sendOtpSchema, verifyOtpSchema, deleteAccountSchema } from "@martly/shared/schemas";
import type { ApiResponse, AuthTokens, LoginResponse, OrgSummary } from "@martly/shared/types";
import type { Permission } from "@martly/shared/constants";
import { authenticate, authenticateOrgSelection } from "../../middleware/auth.js";
import { byBodyField, byIp, rateLimits } from "../../middleware/rate-limit.js";
import { requireRole } from "../../middleware/authorize.js";
import { sendNotification } from "../../services/notification.js";
import { ensureReferralCode } from "../../services/referral-code.js";
import { issueOtp, verifyOtp } from "../../services/otp.js";
import { assertNoOrdersInProgress, deleteAccount } from "../../services/account-deletion.js";
import { issueSession, signAccessToken, signOrgSelectToken } from "../../services/auth-tokens.js";
import { resolvePermissions } from "../../services/permissions.js";
import { freePhoneEmail } from "../../services/phone-email.js";
import { phoneChangeRoutes } from "./phone.js";

interface MeExtras {
  organizationId?: string;
  organizations: OrgSummary[];
  stores: { id: string; name: string }[];
  permissions: Permission[];
  brand: { id: string; name: string; imageUrl: string | null } | null;
}

/** Look up distinct organizations a user belongs to via UserStore → Store → Organization */
async function getUserOrgs(prisma: FastifyInstance["prisma"], userId: string): Promise<OrgSummary[]> {
  const userStores = await prisma.userStore.findMany({
    where: { userId },
    select: { store: { select: { organization: { select: { id: true, name: true, slug: true } } } } },
  });

  const orgMap = new Map<string, OrgSummary>();
  for (const us of userStores) {
    const org = us.store.organization;
    if (!orgMap.has(org.id)) {
      orgMap.set(org.id, { id: org.id, name: org.name, slug: org.slug });
    }
  }
  return Array.from(orgMap.values());
}

const NO_ORG_ROLES: string[] = ["SUPER_ADMIN", "CUSTOMER", "BRAND_PARTNER"];

/** Welcome notification and referral code for a new shopper; neither holds up the sign-up */
function welcome(app: FastifyInstance, userId: string, log: FastifyBaseLogger) {
  sendNotification(app.fcm, app.prisma, {
    userId,
    type: "WELCOME",
    title: "Welcome to Martly!",
    body: "Start exploring fresh groceries and daily essentials near you.",
    data: { screen: "home" },
  });
  ensureReferralCode(app.prisma, userId).catch((err: unknown) => log.error({ err, userId }, "Referral code not created"));
}

/** The account on this phone (unique, so one per number), or a new shopper with a placeholder email */
async function findOrCreatePhoneUser(app: FastifyInstance, phone: string, log: FastifyBaseLogger) {
  const existing = await app.prisma.user.findUnique({ where: { phone } });
  if (existing) return existing;
  const user = await app.prisma.user.create({
    data: {
      email: await freePhoneEmail(app.prisma, phone),
      name: "",
      passwordHash: await bcrypt.hash(crypto.randomUUID(), 10),
      phone,
      role: "CUSTOMER",
    },
  });
  welcome(app, user.id, log);
  return user;
}

export async function authRoutes(app: FastifyInstance) {
  await app.register(phoneChangeRoutes);

  // Password guessing, SMS pumping (each OTP is a paid SMS) and code guessing, per IP and per target. Mobile carriers
  // put many shoppers behind one IP, so the per-IP limits stay roomy and the per-phone/email ones are the tight ones.
  const loginLimit = rateLimits(app, [
    { max: 30, window: "15 minutes", key: byIp },
    { max: 10, window: "15 minutes", key: byBodyField("email") },
  ]);
  const sendOtpLimit = rateLimits(app, [
    { max: 20, window: "1 hour", key: byIp },
    { max: 5, window: "1 hour", key: byBodyField("phone") },
  ]);
  const verifyOtpLimit = rateLimits(app, [
    { max: 40, window: "15 minutes", key: byIp },
    { max: 10, window: "15 minutes", key: byBodyField("phone") },
  ]);
  const registerLimit = rateLimits(app, [{ max: 5, window: "1 hour", key: byIp }]);

  app.post<{ Body: { email: string; password: string } }>("/login", { preHandler: [loginLimit] }, async (request, reply) => {
    const body = loginSchema.parse(request.body);
    const user = await app.prisma.user.findUnique({ where: { email: body.email } });

    if (!user || user.deletedAt || !(await bcrypt.compare(body.password, user.passwordHash))) {
      return reply.unauthorized("Invalid credentials");
    }

    // Platform admins, shoppers and brand partners don't need org context
    if (NO_ORG_ROLES.includes(user.role)) {
      const response: ApiResponse<LoginResponse> = {
        success: true,
        data: { requiresOrgSelection: false, ...(await issueSession(app, user)) },
      };
      return response;
    }

    // Org-scoped roles: look up user's organizations
    const orgs = await getUserOrgs(app.prisma, user.id);

    if (orgs.length === 0) {
      return reply.forbidden("User is not assigned to any organization");
    }

    if (orgs.length === 1) {
      // Auto-select the single org
      const response: ApiResponse<LoginResponse> = {
        success: true,
        data: { requiresOrgSelection: false, ...(await issueSession(app, user, orgs[0].id)) },
      };
      return response;
    }

    // Multiple orgs → require selection
    const temporaryToken = signOrgSelectToken(app, user);

    const response: ApiResponse<LoginResponse> = {
      success: true,
      data: { requiresOrgSelection: true, organizations: orgs, temporaryToken },
    };
    return response;
  });

  // Select organization (initial selection or org switching)
  app.post("/select-org", { preHandler: [authenticateOrgSelection] }, async (request, reply) => {
    const { organizationId } = selectOrgSchema.parse(request.body);
    const user = request.user;

    // SUPER_ADMIN can switch to any org (or set org context)
    if (user.role !== "SUPER_ADMIN") {
      // Verify user belongs to this org via UserStore
      const membership = await app.prisma.userStore.findFirst({
        where: { userId: user.sub, store: { organizationId } },
      });
      if (!membership) {
        return reply.forbidden("You do not belong to this organization");
      }
    }

    const response: ApiResponse<AuthTokens> = {
      success: true,
      data: await issueSession(app, { id: user.sub, email: user.email, role: user.role }, organizationId),
    };
    return response;
  });

  // A phone is an OTP login, so it is only ever saved once proven by an OTP (verify-otp, /phone/verify), never here
  app.post("/register", { preHandler: [registerLimit] }, async (request) => {
    const body = registerSchema.parse(request.body);
    const passwordHash = await bcrypt.hash(body.password, 10);

    const user = await app.prisma.user.create({
      data: {
        email: body.email,
        name: body.name,
        passwordHash,
        role: "CUSTOMER",
      },
    });

    welcome(app, user.id, request.log);

    const response: ApiResponse<AuthTokens> = {
      success: true,
      data: await issueSession(app, user),
    };
    return response;
  });

  // ── OTP Auth (mobile) ────────────────────────────────
  app.post("/send-otp", { preHandler: [sendOtpLimit] }, async (request) => {
    const { phone } = sendOtpSchema.parse(request.body);
    await issueOtp(app.prisma, phone, request.log);

    const response: ApiResponse<{ sent: boolean }> = {
      success: true,
      data: { sent: true },
    };
    return response;
  });

  app.post("/verify-otp", { preHandler: [verifyOtpLimit] }, async (request, reply) => {
    const { phone, otp } = verifyOtpSchema.parse(request.body);

    if (!(await verifyOtp(app.prisma, phone, otp))) {
      return reply.unauthorized("Invalid OTP");
    }
    const user = await findOrCreatePhoneUser(app, phone, request.log);

    // For org-scoped roles (STAFF, STORE_MANAGER, ORG_ADMIN), include organizationId in token
    let organizationId: string | undefined;
    if (!NO_ORG_ROLES.includes(user.role)) {
      const orgs = await getUserOrgs(app.prisma, user.id);
      if (orgs.length === 0) {
        return reply.forbidden("User is not assigned to any organization");
      }
      if (orgs.length > 1) {
        const temporaryToken = signOrgSelectToken(app, user);
        const response: ApiResponse<LoginResponse & { isNewUser: boolean }> = {
          success: true,
          data: { requiresOrgSelection: true, organizations: orgs, temporaryToken, isNewUser: false },
        };
        return response;
      }
      organizationId = orgs[0].id;
    }

    const response: ApiResponse<LoginResponse & { isNewUser: boolean }> = {
      success: true,
      data: {
        requiresOrgSelection: false,
        ...(await issueSession(app, user, organizationId)),
        isNewUser: !user.name,
      },
    };
    return response;
  });

  app.post("/refresh", async (request, reply) => {
    const { refreshToken } = request.body as { refreshToken?: string };
    if (!refreshToken) {
      return reply.badRequest("Refresh token is required");
    }

    let payload: { sub: string; organizationId?: string; type?: string };
    try {
      payload = app.jwt.verify(refreshToken);
    } catch {
      return reply.unauthorized("Invalid or expired refresh token");
    }
    if (payload.type !== "refresh") {
      return reply.unauthorized("Invalid token type");
    }

    // Re-read role and membership so role changes and removals apply at the next refresh
    const account = await app.prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, email: true, role: true, deletedAt: true },
    });
    if (!account || account.deletedAt) {
      return reply.unauthorized("Account no longer exists");
    }
    const { organizationId } = payload;
    // A session started under a role with no organization (a shopper since made staff) has to sign in again and
    // pick one: an org role with no organization would be scoped to nothing
    if (!organizationId && !NO_ORG_ROLES.includes(account.role)) {
      return reply.unauthorized("Your access has changed. Please sign in again.");
    }
    if (organizationId && account.role !== "SUPER_ADMIN") {
      const membership = await app.prisma.userStore.findFirst({
        where: { userId: account.id, store: { organizationId } },
        select: { id: true },
      });
      if (!membership) return reply.unauthorized("You no longer belong to this organization");
    }

    const response: ApiResponse<{ accessToken: string }> = {
      success: true,
      data: { accessToken: await signAccessToken(app, account, organizationId) },
    };
    return response;
  });

  // Update profile (name, phone)
  app.put("/profile", { preHandler: [authenticate] }, async (request, reply) => {
    const { sub } = request.user as { sub: string };
    const body = updateProfileSchema.parse(request.body);
    // A new phone must be verified through /phone/otp + /phone/verify; resending the current one is fine
    if (body.phone !== undefined) {
      const current = await app.prisma.user.findUnique({ where: { id: sub }, select: { phone: true } });
      if ((body.phone || null) !== current?.phone) return reply.badRequest("Verify your new number with an OTP to change it");
      delete body.phone;
    }

    const user = await app.prisma.user.update({
      where: { id: sub },
      data: body,
    });

    const { passwordHash: _hash, ...safeUser } = user;
    const response: ApiResponse<typeof safeUser> = { success: true, data: safeUser };
    return response;
  });

  app.get("/me", { preHandler: [authenticate] }, async (request, reply) => {
    const { sub, organizationId } = request.user as { sub: string; organizationId?: string };
    const user = await app.prisma.user.findUnique({ where: { id: sub } });

    if (!user || user.deletedAt) {
      return reply.unauthorized("Account no longer exists");
    }

    // Look up user's organizations
    const organizations = NO_ORG_ROLES.includes(user.role)
      ? []
      : await getUserOrgs(app.prisma, user.id);
    // Brand partners see their brand's name and logo in the portal
    const brand = user.brandId && user.role === "BRAND_PARTNER"
      ? await app.prisma.brand.findUnique({ where: { id: user.brandId }, select: { id: true, name: true, imageUrl: true } })
      : null;

    // Look up assigned stores for STORE_MANAGER / STAFF / RIDER
    let stores: { id: string; name: string }[] = [];
    if ((user.role === "STORE_MANAGER" || user.role === "STAFF" || user.role === "RIDER") && organizationId) {
      const userStores = await app.prisma.userStore.findMany({
        where: { userId: sub, store: { organizationId } },
        select: { store: { select: { id: true, name: true } } },
      });
      stores = userStores.map((us) => ({ id: us.store.id, name: us.store.name }));
    }

    const permissions = await resolvePermissions(app.prisma, user, organizationId);
    const { passwordHash: _hash, ...safeUser } = user;
    const response: ApiResponse<typeof safeUser & MeExtras> = {
      success: true,
      data: { ...safeUser, organizationId, organizations, stores, permissions, brand },
    };
    return response;
  });

  // Customer self-service account deletion (App Store Guideline 5.1.1(v)):
  // request a confirmation OTP to the account's own phone, then DELETE /me with it
  app.post("/me/deletion-otp", { preHandler: [authenticate, requireRole("CUSTOMER")] }, async (request) => {
    const { sub } = request.user as { sub: string };
    await assertNoOrdersInProgress(app.prisma, sub);
    const user = await app.prisma.user.findUniqueOrThrow({ where: { id: sub }, select: { phone: true } });
    if (user.phone) await issueOtp(app.prisma, user.phone, request.log);

    const response: ApiResponse<{ otpRequired: boolean; phone: string | null }> = {
      success: true,
      data: { otpRequired: Boolean(user.phone), phone: user.phone },
    };
    return response;
  });

  app.delete("/me", { preHandler: [authenticate, requireRole("CUSTOMER")] }, async (request, reply) => {
    const { sub } = request.user as { sub: string };
    const { otp } = deleteAccountSchema.parse(request.body ?? {});
    const user = await app.prisma.user.findUnique({ where: { id: sub }, select: { phone: true, deletedAt: true } });
    if (!user || user.deletedAt) {
      return reply.unauthorized("Account no longer exists");
    }
    if (user.phone && !(otp && (await verifyOtp(app.prisma, user.phone, otp)))) {
      return reply.unauthorized("Invalid OTP");
    }

    await deleteAccount(app.prisma, sub);
    const response: ApiResponse<{ deleted: boolean }> = { success: true, data: { deleted: true } };
    return response;
  });
}
