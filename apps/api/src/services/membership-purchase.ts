import type { FastifyInstance } from "fastify";
import type { Prisma } from "../../generated/prisma/client.js";
import { createRazorpayOrder, ensureRazorpayCustomer, paymentMismatch, refundRazorpayPayment, type RazorpayPayment } from "./payment.js";
import { postEntries } from "./ledger/post.js";
import { notifyMembershipWelcome } from "./notify/service-alerts.js";

export const DURATION_DAYS: Record<string, number> = {
  MONTHLY: 30,
  QUARTERLY: 90,
  ANNUAL: 365,
};

export const DAY_MS = 24 * 60 * 60 * 1000;
const rupees = (n: number) => Math.round(n * 100) / 100;

/**
 * What switching from the current membership to a higher plan costs: the unused share of the current plan's price
 * comes off the new plan's price. Worked out from the plan's price when the membership began, not what was paid for
 * it (an upgrade paid less than the plan is worth) and not today's price (a repriced plan would shift the credit).
 */
export function upgradeQuote(current: { endDate: Date; planPrice: unknown; plan: { duration: string } }, targetPrice: number, now = new Date()) {
  const daysLeft = Math.max(0, Math.ceil((current.endDate.getTime() - now.getTime()) / DAY_MS));
  const totalDays = DURATION_DAYS[current.plan.duration] ?? 30;
  const credit = rupees(Math.min(1, daysLeft / totalDays) * Number(current.planPrice));
  const charge = Math.max(0, rupees(targetPrice - credit));
  return { credit, charge, isFree: charge < 1 };
}

interface PurchaseStart {
  userId: string;
  organizationId: string;
  planId: string;
  /** Set for an upgrade: the membership the new plan replaces */
  previousMembershipId?: string;
  /** Rupees: the plan price, or the upgrade charge after the unused credit */
  amount: number;
}

/** Raises the Razorpay order for a membership checkout and records what it buys, so verify reads the plan from here */
export async function startMembershipPurchase(app: FastifyInstance, start: PurchaseStart) {
  const amountInPaise = Math.round(start.amount * 100);
  const receipt = `${start.previousMembershipId ? "mem_upg" : "mem"}_${start.userId.slice(0, 8)}_${Date.now()}`;
  const customerId = await ensureRazorpayCustomer(app.prisma, start.userId);
  const rpOrder = await createRazorpayOrder(amountInPaise, "membership", receipt, customerId);
  await app.prisma.membershipPurchase.create({
    data: { ...start, amount: amountInPaise / 100, razorpayOrderId: rpOrder.id },
  });
  return { razorpayOrderId: rpOrder.id, amountInPaise, customerId };
}

type Tx = Prisma.TransactionClient;
type Purchase = Prisma.MembershipPurchaseGetPayload<{ include: { plan: true } }>;

/**
 * Why the purchase can't be granted any more, or null. Run with the customer's row locked, so two purchases settling
 * at once see each other: a new membership needs no live one in the org, and an upgrade needs the one it replaces live.
 */
async function blockedReason(tx: Tx, purchase: Purchase): Promise<string | null> {
  await tx.$queryRaw`SELECT id FROM users WHERE id = ${purchase.userId} FOR UPDATE`;
  const live = await tx.userMembership.findMany({
    where: { userId: purchase.userId, organizationId: purchase.organizationId, status: "ACTIVE", endDate: { gt: new Date() } },
    select: { id: true },
  });
  if (!purchase.previousMembershipId) return live.length ? "You already have an active membership" : null;
  const replacing = live.some((m) => m.id === purchase.previousMembershipId);
  return replacing ? null : "The membership this upgrade was for has already changed";
}

/** Grants the purchase; null when the membership an upgrade replaces stopped being live (it is then refunded) */
async function activate(tx: Tx, purchase: Purchase, paymentId: string) {
  if (purchase.previousMembershipId) {
    const { count } = await tx.userMembership.updateMany({
      where: { id: purchase.previousMembershipId, userId: purchase.userId, status: "ACTIVE" },
      data: { status: "CANCELLED" },
    });
    if (count === 0) return null;
  }
  const now = new Date();
  const days = DURATION_DAYS[purchase.plan.duration] ?? 30;
  const membership = await tx.userMembership.create({
    data: {
      userId: purchase.userId, planId: purchase.planId, organizationId: purchase.organizationId, status: "ACTIVE",
      startDate: now, endDate: new Date(now.getTime() + days * DAY_MS), pricePaid: purchase.amount, planPrice: purchase.plan.price,
      razorpayOrderId: purchase.razorpayOrderId, razorpayPaymentId: paymentId, previousMembershipId: purchase.previousMembershipId,
    },
    include: { plan: true },
  });
  await postEntries(tx, [{
    organizationId: purchase.organizationId, type: "MEMBERSHIP_SALE", amount: Number(purchase.amount),
    sourceType: "MEMBERSHIP", sourceId: paymentId, memo: `Membership sale · ${purchase.plan.name} · ${membership.id.slice(0, 8)}`,
  }]);
  return membership;
}

/** A membership granted; a payment that can't settle the purchase; or one that bought nothing and was refunded */
export type MembershipSettlement =
  | { membership: Prisma.UserMembershipGetPayload<{ include: { plan: true } }> }
  | { mismatch: string }
  | { refunded: string };

/**
 * Grants the membership a captured payment bought, exactly once (the app's verify and the webhook can both land
 * here). Null when the payment's Razorpay order is no membership purchase (of `userId`, when given).
 */
export async function settleMembershipPurchase(app: FastifyInstance, payment: RazorpayPayment, userId?: string): Promise<MembershipSettlement | null> {
  if (!payment.orderId) return null;
  const purchase = await app.prisma.membershipPurchase.findUnique({ where: { razorpayOrderId: payment.orderId }, include: { plan: true } });
  if (!purchase || (userId && purchase.userId !== userId)) return null;
  const mismatch = paymentMismatch(payment, { razorpayOrderId: purchase.razorpayOrderId, amountInPaise: Math.round(Number(purchase.amount) * 100) });
  if (mismatch) return { mismatch };

  type Outcome = { blocked: string } | { created: NonNullable<Awaited<ReturnType<typeof activate>>> } | null;
  const outcome = await app.prisma.$transaction(async (tx): Promise<Outcome> => {
    const { count } = await tx.membershipPurchase.updateMany({
      where: { id: purchase.id, paidAt: null },
      data: { paidAt: new Date(), razorpayPaymentId: payment.id },
    });
    if (count === 0) return null;
    const blocked = await blockedReason(tx, purchase);
    if (blocked) return { blocked };
    const created = await activate(tx, purchase, payment.id);
    return created ? { created } : { blocked: "The membership this upgrade was for has already changed" };
  });
  if (outcome && "created" in outcome) {
    notifyMembershipWelcome(app.fcm, app.prisma, purchase.userId, outcome.created.plan.name, outcome.created.endDate);
    return { membership: outcome.created };
  }
  if (outcome) return refundUnneeded(app, payment.id, `${outcome.blocked}, so this payment is being refunded`);
  return alreadySettled(app, purchase.id, payment.id);
}

/** A repeat settle of the payment that paid the purchase gets its membership; any other payment on it is extra */
async function alreadySettled(app: FastifyInstance, purchaseId: string, paymentId: string): Promise<MembershipSettlement> {
  const paid = await app.prisma.membershipPurchase.findUniqueOrThrow({ where: { id: purchaseId }, select: { razorpayPaymentId: true } });
  if (paid.razorpayPaymentId !== paymentId) return refundUnneeded(app, paymentId, "This membership was already paid, so this payment is being refunded");
  const membership = await app.prisma.userMembership.findFirst({ where: { razorpayPaymentId: paymentId }, include: { plan: true } });
  return membership ? { membership } : { refunded: "This payment was refunded because the membership couldn't be granted" };
}

/** Refunds a payment that bought nothing; a failed refund is logged at error level for finance to refund by hand */
async function refundUnneeded(app: FastifyInstance, paymentId: string, why: string): Promise<MembershipSettlement> {
  await refundRazorpayPayment(paymentId).catch((err: unknown) => {
    app.log.error({ err, paymentId, why }, "Membership payment refund failed: refund it by hand in Razorpay");
  });
  return { refunded: why };
}
