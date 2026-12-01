import type { FastifyInstance, FastifyRequest } from "fastify";
import type { ApiResponse } from "@martly/shared/types";
import { authenticate } from "../../middleware/auth.js";
import { requirePermission } from "../../middleware/authorize.js";
import { Permission } from "@martly/shared/constants";
import {
  fetchPayment,
  getRazorpayKeyId,
  isRazorpayConfigured,
  verifyRazorpaySignature,
} from "../../services/payment.js";
import { sendWalletNotification } from "../../services/notification.js";
import { createRecharge, settleRecharge } from "../../services/wallet-recharge.js";
import { getOrgStoreIds, getOrgUser } from "../../middleware/org-scope.js";
import { verifyPaymentSchema, walletAdjustSchema, walletRechargeSchema } from "@martly/shared/schemas";
import { goodwillPayer, supportCreditLeft } from "../../services/ledger/goodwill.js";
import { postEntries } from "../../services/ledger/post.js";
import { formatOrderRef } from "../../services/notify/copy.js";
import { lockWalletBalance } from "../../services/order-guards.js";

const STORE_LEVEL = new Set(["STORE_MANAGER", "STAFF", "RIDER"]);

export async function walletRoutes(app: FastifyInstance) {
  /** The stores a staff member is limited to; undefined for super and org admins, who act for the whole organization */
  async function ownStores(request: FastifyRequest): Promise<string[] | undefined> {
    return STORE_LEVEL.has(getOrgUser(request).role) ? getOrgStoreIds(request, app.prisma) : undefined;
  }

  /** A customer of the stores the staff member works for: any in the org for an org admin, their own stores' for the rest */
  async function customerInOrg(request: FastifyRequest, userId: string): Promise<boolean> {
    const storeIds = await getOrgStoreIds(request, app.prisma);
    if (!storeIds) return getOrgUser(request).role === "SUPER_ADMIN";
    const ordered = await app.prisma.order.findFirst({ where: { userId, storeId: { in: storeIds } }, select: { id: true } });
    return !!ordered;
  }

  // Get wallet balance + recent transactions
  app.get("/", { preHandler: [authenticate] }, async (request) => {
    const user = getOrgUser(request);

    const [userData, transactions] = await Promise.all([
      app.prisma.user.findUnique({
        where: { id: user.sub },
        select: { walletBalance: true },
      }),
      app.prisma.walletTransaction.findMany({
        where: { userId: user.sub },
        orderBy: { createdAt: "desc" },
        take: 50,
        select: {
          id: true,
          type: true,
          amount: true,
          balanceAfter: true,
          description: true,
          orderId: true,
          reason: true,
          createdAt: true,
        },
      }),
    ]);

    const response: ApiResponse<{
      balance: number;
      transactions: typeof transactions;
    }> = {
      success: true,
      data: {
        balance: Number(userData?.walletBalance ?? 0),
        transactions,
      },
    };
    return response;
  });

  // Create Razorpay order for wallet recharge
  app.post(
    "/recharge",
    { preHandler: [authenticate] },
    async (request) => {
      const user = getOrgUser(request);
      const { amount } = walletRechargeSchema.parse(request.body);

      if (!isRazorpayConfigured()) {
        throw Object.assign(new Error("Payment gateway not configured"), { statusCode: 503 });
      }

      const { razorpayOrderId, amountInPaise, customerId } = await createRecharge(app, user.sub, amount);

      return {
        success: true,
        data: {
          razorpay_order_id: razorpayOrderId,
          amount: amountInPaise,
          currency: "INR",
          key_id: getRazorpayKeyId(),
          customer_id: customerId,
        },
      } satisfies ApiResponse<{
        razorpay_order_id: string;
        amount: number;
        currency: string;
        key_id: string;
        customer_id: string;
      }>;
    },
  );

  // Verify Razorpay payment and credit wallet
  app.post(
    "/recharge/verify",
    { preHandler: [authenticate] },
    async (request) => {
      const user = getOrgUser(request);
      const { razorpay_payment_id, razorpay_order_id, razorpay_signature } = verifyPaymentSchema.parse(request.body);

      if (!verifyRazorpaySignature(razorpay_order_id, razorpay_payment_id, razorpay_signature)) {
        throw Object.assign(new Error("Invalid payment signature"), { statusCode: 400 });
      }

      // The credited amount is the one recorded when the top-up was created, never the client's
      const payment = await fetchPayment(razorpay_payment_id);
      if (payment.orderId !== razorpay_order_id) throw Object.assign(new Error("Payment does not belong to this recharge"), { statusCode: 400 });
      const settled = await settleRecharge(app, payment, user.sub);
      if (!settled) throw Object.assign(new Error("Recharge not found"), { statusCode: 404 });
      if ("mismatch" in settled) throw Object.assign(new Error(settled.mismatch), { statusCode: 400 });

      return { success: true, data: settled } satisfies ApiResponse<{ balance: number }>;
    },
  );

  // Admin: Get wallet balance + transactions for a specific user
  app.get<{ Params: { userId: string } }>(
    "/admin/:userId",
    { preHandler: [authenticate, requirePermission(Permission.REFUNDS_ISSUE)] },
    async (request, reply) => {
      const { userId } = request.params;
      if (!(await customerInOrg(request, userId))) return reply.forbidden("Access denied");
      // Org staff see the wallet moves their organization made, not the customer's dealings with other stores
      const actor = getOrgUser(request);
      const storeIds = await ownStores(request);
      const scope = actor.role === "SUPER_ADMIN" ? {} : { organizationId: actor.organizationId, ...(storeIds ? { storeId: { in: storeIds } } : {}) };

      const [userData, transactions] = await Promise.all([
        app.prisma.user.findUnique({
          where: { id: userId },
          select: { walletBalance: true },
        }),
        app.prisma.walletTransaction.findMany({
          where: { userId, ...scope },
          orderBy: { createdAt: "desc" },
          take: 50,
          select: {
            id: true,
            type: true,
            amount: true,
            balanceAfter: true,
            description: true,
            orderId: true,
            reason: true,
            createdAt: true,
          },
        }),
      ]);

      if (!userData) return reply.notFound("User not found");

      return {
        success: true,
        data: {
          balance: Number(userData.walletBalance),
          transactions,
        },
      } satisfies ApiResponse<{ balance: number; transactions: typeof transactions }>;
    },
  );

  // Admin: Credit or debit a user's wallet
  app.post<{ Params: { userId: string } }>(
    "/admin/:userId/adjust",
    { preHandler: [authenticate, requirePermission(Permission.REFUNDS_ISSUE)] },
    async (request, reply) => {
      const { userId } = request.params;
      if (!(await customerInOrg(request, userId))) return reply.forbidden("Access denied");
      const { type, amount, description, orderId, fundedBy } = walletAdjustSchema.parse(request.body);

      const user = await app.prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
      if (!user) return reply.notFound("User not found");

      const storeIds = await ownStores(request);
      const payer = await goodwillPayer(app.prisma, { ...getOrgUser(request), storeIds }, userId, { orderId, fundedBy });
      const note = description || "Balance adjusted by support";

      const result = await app.prisma.$transaction(async (tx) => {
        // Checked under a lock so a debit and a concurrent order can't both spend the same balance
        const balance = await lockWalletBalance(tx, userId);
        if (type === "DEBIT" && balance < amount) {
          throw Object.assign(new Error(`Insufficient balance. Current balance: \u20B9${balance.toFixed(0)}`), { statusCode: 400 });
        }
        // Org staff can only take back support credit their own organization gave; the rest of the wallet is the
        // customer's money (top-ups, refunds from other stores)
        if (type === "DEBIT" && payer && getOrgUser(request).role !== "SUPER_ADMIN") {
          const reclaimable = await supportCreditLeft(tx, userId, payer.organizationId, storeIds);
          if (amount > reclaimable) {
            throw Object.assign(new Error(`You can take back at most \u20B9${reclaimable.toFixed(0)} of support credit your stores gave`), { statusCode: 400 });
          }
        }
        const updatedUser = await tx.user.update({
          where: { id: userId },
          data: {
            walletBalance: type === "CREDIT"
              ? { increment: amount }
              : { decrement: amount },
          },
          select: { walletBalance: true },
        });

        const txn = await tx.walletTransaction.create({
          data: {
            userId,
            type,
            amount,
            balanceAfter: updatedUser.walletBalance,
            description: note,
            reason: "SUPPORT",
            orderId: payer?.orderId,
            organizationId: payer?.organizationId,
            storeId: payer?.storeId,
          },
        });
        // A credit the organization funds comes off its balance; taking credit back returns it
        if (payer) {
          const onOrder = payer.orderId ? ` · order ${formatOrderRef(payer.orderId)}` : "";
          await postEntries(tx, [{
            ...payer, type: "GOODWILL_DEBIT", amount: type === "CREDIT" ? -amount : amount,
            sourceType: "WALLET_TXN", sourceId: txn.id, memo: `Support wallet ${type === "CREDIT" ? "credit" : "debit"}: ${note}${onOrder}`,
            createdBy: getOrgUser(request).sub,
          }]);
        }

        return updatedUser;
      });

      sendWalletNotification(app.fcm, app.prisma, userId, type, amount, note);

      return {
        success: true,
        data: { balance: Number(result.walletBalance) },
      } satisfies ApiResponse<{ balance: number }>;
    },
  );
}
