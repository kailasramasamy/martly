import type { Prisma, PrismaClient } from "../../../generated/prisma/client.js";
import { deliveryFeeTo } from "../delivery/fee.js";
import { deliveryFeeAfterWaivers, memberBenefits, priceLine, type PricedLine } from "../line-pricing.js";
import { scheduledDates } from "../../utils/subscription-dates.js";
import { endOfDayUTC, formatDate, tomorrowIST } from "../../utils/timezone.js";
import { dueStatus, isDue, orderable } from "./basket.js";

export const STORE_PRODUCT_INCLUDE = {
  storeProduct: {
    include: {
      product: { select: { id: true, name: true, imageUrl: true, translations: true, isActive: true } },
      variant: {
        select: {
          id: true, name: true, unitType: true, unitValue: true, mrp: true,
          discountType: true, discountValue: true, discountStart: true, discountEnd: true,
        },
      },
    },
  },
};

const previewInclude = { items: { include: STORE_PRODUCT_INCLUDE } } as const;
type PreviewSubscription = Prisma.SubscriptionGetPayload<{ include: typeof previewInclude }>;
type Listing = PreviewSubscription["items"][number]["storeProduct"];
type Day = { start: Date; end: Date };
type Benefits = { isMember: boolean; freeDelivery: boolean };

const feeStoreSelect = {
  organizationId: true, latitude: true, longitude: true, deliveryRadius: true, freeDeliveryThreshold: true,
  subscriptionCutoffTime: true, subscriptionWindowStart: true, subscriptionWindowEnd: true,
} as const;
type FeeStore = Prisma.StoreGetPayload<{ select: typeof feeStoreSelect }>;

/** A line of tomorrow's basket for the app, from a subscription, an add-on, or an order already placed */
type PreviewLine = { storeProductId: string; quantity: number; source: "subscription" | "addon"; pricing: { lineTotal: number } } & Record<string, unknown>;

/** A basket line for the app: the unit price it is charged at, and the line total after any buy X get Y free units */
const previewPricing = (l: PricedLine) => ({ ...l.pricing, effectivePrice: l.unitPrice, freeQuantity: l.freeQuantity, lineTotal: l.totalPrice });

/** The calendar on a subscription's page: the days the scheduler will deliver (or already placed), and the ones skipped */
export async function deliveryCalendar(prisma: PrismaClient, sub: {
  id: string; status: string; frequency: string; selectedDays: number[]; nextDeliveryDate: Date; pausedUntil: Date | null; skippedDates: { date: Date }[];
}) {
  const length = sub.frequency === "MONTHLY" ? 35 : sub.frequency === "BIWEEKLY" ? 21 : 7;
  const from = tomorrowIST();
  const to = new Date(from.getTime() + (length - 1) * 86_400_000);
  const placed = await prisma.order.findMany({
    where: { subscriptionId: sub.id, status: { not: "CANCELLED" }, scheduledDate: { gte: from, lte: endOfDayUTC(to) } }, select: { scheduledDate: true },
  });
  // A pause with an end resumes after it; one without an end, or a cancelled subscription, delivers nothing
  const live = sub.status === "ACTIVE" || (sub.status === "PAUSED" && sub.pausedUntil != null);
  const upcoming = live ? scheduledDates(sub.nextDeliveryDate, sub.frequency, sub.selectedDays, from, to) : [];
  const scheduled = new Set([
    ...upcoming.filter((d) => sub.status !== "PAUSED" || d > sub.pausedUntil!).map(formatDate),
    ...placed.flatMap((o) => (o.scheduledDate ? [formatDate(o.scheduledDate)] : [])),
  ]);
  const skipped = new Set(sub.skippedDates.map((s) => formatDate(s.date)));
  return Array.from({ length }, (_, i) => {
    const date = formatDate(new Date(from.getTime() + i * 86_400_000));
    return { date, scheduled: scheduled.has(date), skipped: skipped.has(date) };
  });
}

/** Whether the scheduler's dates for this subscription land on `day` */
const deliversOn = (sub: { nextDeliveryDate: Date; frequency: string; selectedDays: number[] }, day: Date) =>
  scheduledDates(sub.nextDeliveryDate, sub.frequency, sub.selectedDays, day, day).length > 0;

/** Whether any of the shopper's subscriptions at the store delivers on `day`: add-ons only ever ride along with one */
export async function anyDeliveryOn(prisma: PrismaClient, userId: string, storeId: string, day: Date) {
  const subs = await prisma.subscription.findMany({
    where: { userId, storeId, ...dueStatus(day) },
    select: { nextDeliveryDate: true, frequency: true, selectedDays: true, skippedDates: { where: { date: day }, select: { id: true } } },
  });
  return subs.some((s) => s.skippedDates.length === 0 && deliversOn(s, day));
}

function subscriptionLines(sub: PreviewSubscription, overrides: Map<string, number>, isMember: boolean) {
  return sub.items.flatMap((item) => {
    const key = `${sub.id}:${item.storeProductId}`;
    const quantity = overrides.get(key) ?? item.quantity;
    if (quantity === 0 || !orderable(item.storeProduct)) return [];
    return [{
      storeProductId: item.storeProductId, quantity, source: "subscription" as const, subscriptionId: sub.id,
      product: item.storeProduct.product, variant: item.storeProduct.variant,
      pricing: previewPricing(priceLine(item.storeProduct, quantity, isMember)),
      isOverridden: overrides.has(key), defaultQuantity: item.quantity,
    }];
  });
}

function addOnLines(addOns: { storeProductId: string; quantity: number; storeProduct: Listing }[], isMember: boolean) {
  return addOns.filter((a) => orderable(a.storeProduct)).map((a) => ({
    storeProductId: a.storeProductId, quantity: a.quantity, source: "addon" as const,
    product: a.storeProduct.product, variant: a.storeProduct.variant,
    pricing: previewPricing(priceLine(a.storeProduct, a.quantity, isMember)),
  }));
}

/** The fee this subscription's own order pays: each subscription is a separate order to its own address */
async function subscriptionFee(prisma: PrismaClient, storeId: string, store: FeeStore, sub: PreviewSubscription, itemsTotal: number, benefits: Benefits) {
  const point = sub.deliveryLat != null && sub.deliveryLng != null ? { lat: sub.deliveryLat, lng: sub.deliveryLng } : null;
  const delivery = await deliveryFeeTo(prisma, storeId, store, point);
  return deliveryFeeAfterWaivers(delivery.serviceable ? delivery.fee : 0, itemsTotal, store.freeDeliveryThreshold, benefits.freeDelivery);
}

/** Tomorrow's orders already placed after the cutoff, shown as charged */
async function placedOrders(prisma: PrismaClient, subs: PreviewSubscription[], day: Day) {
  // A line that isn't one of the subscription's items was an add-on that went with its order
  const itemsOf = new Map(subs.map((s) => [s.id, new Set(s.items.map((i) => i.storeProductId))]));
  const orders = await prisma.order.findMany({
    where: { subscriptionId: { in: subs.map((s) => s.id) }, status: { not: "CANCELLED" }, scheduledDate: { gte: day.start, lte: day.end } },
    select: {
      subscriptionId: true, deliveryFee: true,
      items: {
        select: {
          storeProductId: true, quantity: true, unitPrice: true, totalPrice: true, freeQuantity: true, originalPrice: true,
          product: { select: { id: true, name: true, imageUrl: true, translations: true } },
          variant: { select: { id: true, name: true, unitType: true, unitValue: true, mrp: true } },
        },
      },
    },
  });
  return new Map(orders.map((o) => [o.subscriptionId!, {
    fee: Number(o.deliveryFee ?? 0),
    lines: o.items.map((it) => {
      const unit = Number(it.unitPrice);
      const original = it.originalPrice != null ? Number(it.originalPrice) : unit;
      return {
        storeProductId: it.storeProductId, quantity: it.quantity, subscriptionId: o.subscriptionId!,
        source: itemsOf.get(o.subscriptionId!)?.has(it.storeProductId) ? "subscription" as const : "addon" as const,
        product: it.product, variant: it.variant, isOverridden: false, defaultQuantity: it.quantity,
        pricing: { effectivePrice: unit, originalPrice: original, savingsAmount: Math.max(0, original - unit), freeQuantity: it.freeQuantity, lineTotal: Number(it.totalPrice) },
      };
    }),
  }]));
}

/** The subscriptions due tomorrow, oldest first as the scheduler places them; skipped ones and other days left out */
async function deliveringTomorrow(prisma: PrismaClient, userId: string, storeId: string, day: Day) {
  // Every subscription at the store: one paused or cancelled after its order was placed still gets that order
  const all = await prisma.subscription.findMany({
    where: { userId, storeId },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    include: { ...previewInclude, skippedDates: { where: { date: day.start } } },
  });
  const placed = await placedOrders(prisma, all, day);
  const subs = all.filter((s) => isDue(s, day.start));
  const delivering = all.filter((s) => placed.has(s.id) || (isDue(s, day.start) && s.skippedDates.length === 0 && deliversOn(s, day.start)));
  return { subs, delivering, placed };
}

/**
 * Tomorrow's basket as the scheduler will charge it: each subscription is its own order with its own delivery fee,
 * the day's add-ons go with the first one, and orders already placed after the cutoff show as placed. Null for no store.
 */
export async function basketPreview(prisma: PrismaClient, userId: string, storeId: string) {
  const store = await prisma.store.findUnique({ where: { id: storeId }, select: feeStoreSelect });
  if (!store) return null;
  const benefits = await memberBenefits(prisma, userId, store.organizationId);
  const start = tomorrowIST();
  const day = { start, end: endOfDayUTC(start) };
  const { subs, delivering, placed } = await deliveringTomorrow(prisma, userId, storeId, day);
  const [overrideRows, addOns, user] = await Promise.all([
    prisma.subscriptionItemOverride.findMany({ where: { subscriptionId: { in: delivering.map((s) => s.id) }, deliveryDate: { gte: day.start, lte: day.end } } }),
    prisma.basketAddOn.findMany({ where: { userId, storeId, deliveryDate: { gte: day.start, lte: day.end } }, include: STORE_PRODUCT_INCLUDE }),
    prisma.user.findUnique({ where: { id: userId }, select: { walletBalance: true } }),
  ]);
  const overrides = new Map(overrideRows.map((o) => [`${o.subscriptionId}:${o.storeProductId}`, o.quantity]));
  const pending = delivering.filter((s) => !placed.has(s.id));
  const orders = await Promise.all(delivering.map(async (sub): Promise<{ lines: PreviewLine[]; fee: number }> => {
    const done = placed.get(sub.id);
    if (done) return done;
    const lines = [...subscriptionLines(sub, overrides, benefits.isMember), ...(sub === pending[0] ? addOnLines(addOns, benefits.isMember) : [])];
    const itemsTotal = lines.reduce((s, l) => s + l.pricing.lineTotal, 0);
    return { lines, fee: lines.length ? await subscriptionFee(prisma, storeId, store, sub, itemsTotal, benefits) : 0 };
  }));
  // Still to come out of the wallet: orders not placed yet whose subscription pays by wallet (placed ones are paid)
  const walletDue = orders.reduce((s, o, i) => {
    const sub = delivering[i];
    return placed.has(sub.id) || !sub.autoPayWithWallet ? s : s + o.fee + o.lines.reduce((t, l) => t + l.pricing.lineTotal, 0);
  }, 0);
  const items = orders.flatMap((o) => o.lines);
  const subtotal = items.reduce((s, l) => s + l.pricing.lineTotal, 0);
  const deliveryFee = orders.reduce((s, o) => s + o.fee, 0);
  return {
    deliveryDate: formatDate(start), cutoffTime: store.subscriptionCutoffTime,
    deliveryWindowStart: store.subscriptionWindowStart, deliveryWindowEnd: store.subscriptionWindowEnd,
    items, subtotal: Math.round(subtotal * 100) / 100, deliveryFee, total: Math.round((subtotal + deliveryFee) * 100) / 100,
    walletBalance: Number(user?.walletBalance ?? 0), walletDue: Math.round(walletDue * 100) / 100, hasActiveSubscriptions: subs.length > 0 || placed.size > 0,
  };
}
