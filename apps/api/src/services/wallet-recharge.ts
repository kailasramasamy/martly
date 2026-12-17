import type { FastifyInstance } from "fastify";
import { createRazorpayOrder, ensureRazorpayCustomer, paymentMismatch, type RazorpayPayment } from "./payment.js";
import { sendWalletNotification } from "./notification.js";

/** Creates the Razorpay order for a top-up and records the amount server-side, so verify never trusts the client */
export async function createRecharge(app: FastifyInstance, userId: string, amount: number) {
  const customerId = await ensureRazorpayCustomer(app.prisma, userId);
  const amountInPaise = Math.round(amount * 100);
  const rpOrder = await createRazorpayOrder(amountInPaise, "wallet", `w_${userId.slice(0, 8)}_${Date.now()}`, customerId);
  await app.prisma.walletRecharge.create({ data: { userId, razorpayOrderId: rpOrder.id, amount: amountInPaise / 100 } });
  return { razorpayOrderId: rpOrder.id, amountInPaise, customerId };
}

/**
 * Credits a top-up exactly once, and only for a payment Razorpay captured in full for it. The app's verify call and
 * Razorpay's webhook both land here; whichever flips PENDING→PAID first credits, the other is a no-op.
 * Null for an unknown order (of `userId`, when given); a mismatch when the payment didn't pay the top-up in full.
 */
export async function settleRecharge(app: FastifyInstance, payment: RazorpayPayment, userId?: string) {
  if (!payment.orderId) return null;
  const recharge = await app.prisma.walletRecharge.findUnique({ where: { razorpayOrderId: payment.orderId } });
  if (!recharge || (userId && recharge.userId !== userId)) return null;
  const mismatch = paymentMismatch(payment, { razorpayOrderId: recharge.razorpayOrderId, amountInPaise: Math.round(Number(recharge.amount) * 100) });
  if (mismatch) return { mismatch };
  const paymentId = payment.id;

  const credited = await app.prisma.$transaction(async (tx) => {
    const { count } = await tx.walletRecharge.updateMany({
      where: { id: recharge.id, status: "PENDING" },
      data: { status: "PAID", razorpayPaymentId: paymentId },
    });
    if (count === 0) return false;
    const user = await tx.user.update({
      where: { id: recharge.userId },
      data: { walletBalance: { increment: recharge.amount } },
      select: { walletBalance: true },
    });
    await tx.walletTransaction.create({
      data: { userId: recharge.userId, type: "CREDIT", amount: recharge.amount, balanceAfter: user.walletBalance, description: "Wallet recharge via Razorpay", reason: "RECHARGE" },
    });
    return true;
  });
  // Already credited: by this payment (a repeat verify or webhook), or by another, which makes this one extra
  if (!credited) {
    const paid = await app.prisma.walletRecharge.findUniqueOrThrow({ where: { id: recharge.id }, select: { razorpayPaymentId: true } });
    if (paid.razorpayPaymentId !== paymentId) return { mismatch: "This top-up was already paid" };
  }

  if (credited) sendWalletNotification(app.fcm, app.prisma, recharge.userId, "CREDIT", recharge.amount.toNumber(), "Wallet recharge");
  const user = await app.prisma.user.findUniqueOrThrow({ where: { id: recharge.userId }, select: { walletBalance: true } });
  return { balance: Number(user.walletBalance) };
}
