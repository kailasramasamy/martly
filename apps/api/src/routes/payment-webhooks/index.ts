import type { FastifyInstance } from "fastify";
import { refundRazorpayPayment, verifyRazorpayWebhook } from "../../services/payment.js";
import { settleAttemptPayment } from "../../services/order-payment.js";
import { settleMembershipPurchase } from "../../services/membership-purchase.js";
import { settleRecharge } from "../../services/wallet-recharge.js";
import { fulfilAdOrder } from "../../services/marketing/billing.js";
import { settleDue } from "../../services/ledger/dues.js";
import { recordSubscriptionCharge, updateSubscriptionStatus } from "../../services/marketing/subscriptions.js";
import { markPaymentFailed } from "../../services/notify/order-alerts.js";
import { notifyOwners } from "../../services/marketing/renewals.js";

interface RazorpayEvent {
  event: string;
  payload?: {
    order?: { entity?: { id?: string } };
    payment?: { entity?: { id?: string; amount?: number; order_id?: string; status?: string } };
    subscription?: { entity?: { id?: string; notes?: { organizationId?: string } } };
  };
}

const SUBSCRIPTION_STATUS = {
  "subscription.activated": "ACTIVE",
  "subscription.pending": "PENDING",
  "subscription.halted": "HALTED",
  "subscription.cancelled": "CANCELLED",
  "subscription.completed": "COMPLETED",
} as const;

/**
 * Razorpay calls this when an order is paid or a plan subscription is charged or changes state, so purchases
 * complete even if the app closed before verifying.
 * The signature covers the raw body, so this scope keeps JSON bodies as text.
 */
async function onOrderPaid(app: FastifyInstance, event: RazorpayEvent) {
  const razorpayOrderId = event.payload?.order?.entity?.id;
  if (event.event !== "order.paid" || !razorpayOrderId) return;
  const paymentId = event.payload?.payment?.entity?.id;
  // Marketing orders, balance dues, customer orders and wallet top-ups are all settled here
  const adOrder = await app.prisma.adOrder.findUnique({ where: { razorpayOrderId }, select: { id: true } });
  if (adOrder) await fulfilAdOrder(app.prisma, adOrder.id, { paymentId }, app.fcm);
  if (!paymentId) return;
  const due = await app.prisma.balanceDue.findUnique({ where: { razorpayOrderId }, select: { id: true } });
  if (due) {
    await settleDue(app.prisma, app.fcm, due.id, { paymentId, amountInPaise: event.payload?.payment?.entity?.amount });
    return;
  }
  const entity = event.payload?.payment?.entity;
  const payment = { id: paymentId, orderId: entity?.order_id ?? razorpayOrderId, amount: Number(entity?.amount), status: entity?.status ?? "" };
  // Customer orders (any of their attempts), memberships and wallet top-ups are bound to the amount they were raised for
  const settled = (await settleAttemptPayment(app, payment)) ?? (await settleMembershipPurchase(app, payment)) ?? (await settleRecharge(app, payment));
  const unsettled = settled && "mismatch" in settled ? settled.mismatch : null;
  if (unsettled) await refundUnsettled(app, payment, unsettled);
}

/**
 * Captured money that settles nothing (a wrong amount, or an order it doesn't fit) goes back to the customer, so it's
 * never kept for nothing. A failed refund is logged at error level for finance to refund by hand in Razorpay.
 */
async function refundUnsettled(app: FastifyInstance, payment: { id: string; orderId: string | null; status: string }, reason: string) {
  if (payment.status !== "captured") return;
  // An older order's expected amount is worked out afresh and can drift after it was paid; a redelivered webhook for
  // the payment that already settled it must not refund it
  const settledOrder = await app.prisma.order.findFirst({ where: { razorpayPaymentId: payment.id }, select: { id: true } });
  if (settledOrder) return;
  await refundRazorpayPayment(payment.id).then(
    () => app.log.warn({ paymentId: payment.id, razorpayOrderId: payment.orderId, reason }, "Webhook payment refunded: it settles nothing"),
    (err: unknown) => app.log.error({ err, paymentId: payment.id, razorpayOrderId: payment.orderId, reason }, "Webhook payment settles nothing and its refund failed: refund it by hand"),
  );
}

/** A failed payment attempt on a customer order: flag it and tell the customer (they can retry the same order) */
async function onPaymentFailed(app: FastifyInstance, event: RazorpayEvent) {
  const payment = event.payload?.payment?.entity;
  const razorpayOrderId = payment?.order_id ?? event.payload?.order?.entity?.id;
  if (!payment?.id || !razorpayOrderId) return;
  const attempt = await app.prisma.paymentAttempt.findUnique({ where: { razorpayOrderId }, select: { orderId: true } });
  if (attempt) await markPaymentFailed(app, attempt.orderId, payment.id);
}

/** Monthly plan charges and subscription state changes; a halted one (payments failing) is told to the owners */
async function onSubscriptionEvent(app: FastifyInstance, event: RazorpayEvent) {
  const subscriptionId = event.payload?.subscription?.entity?.id;
  const payment = event.payload?.payment?.entity;
  if (!subscriptionId) return;
  if (event.event === "subscription.charged" && payment?.id && payment.amount) {
    await recordSubscriptionCharge(app.prisma, subscriptionId, { id: payment.id, amount: payment.amount });
    return;
  }
  const status = SUBSCRIPTION_STATUS[event.event as keyof typeof SUBSCRIPTION_STATUS];
  if (!status || !(await updateSubscriptionStatus(app.prisma, subscriptionId, status))) return;
  const organizationId = event.payload?.subscription?.entity?.notes?.organizationId;
  if (status === "HALTED" && organizationId) {
    await notifyOwners(app.fcm, app.prisma, organizationId, "Your plan's renewal payment failed",
      "Update your payment method in Marketing plan; your plan stays active until the end of the paid month.");
  }
}

export async function paymentWebhookRoutes(app: FastifyInstance) {
  app.addContentTypeParser("application/json", { parseAs: "string" }, (_request, body, done) => done(null, body));

  app.post("/razorpay", async (request, reply) => {
    const raw = request.body as string;
    const signature = request.headers["x-razorpay-signature"];
    if (typeof signature !== "string" || !verifyRazorpayWebhook(raw, signature)) return reply.unauthorized("Bad signature");
    const event = JSON.parse(raw) as RazorpayEvent;
    if (event.event.startsWith("subscription.")) await onSubscriptionEvent(app, event);
    else if (event.event === "payment.failed") await onPaymentFailed(app, event);
    else await onOrderPaid(app, event);
    return { received: true };
  });
}
