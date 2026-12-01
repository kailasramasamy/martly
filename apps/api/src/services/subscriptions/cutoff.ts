import type { FastifyInstance } from "fastify";
import type { Prisma } from "../../../generated/prisma/client.js";
import { calculateNextDeliveryDate } from "../../utils/subscription-dates.js";
import { currentISTTime, formatDate, tomorrowIST } from "../../utils/timezone.js";

type Db = Prisma.TransactionClient | FastifyInstance["prisma"];

/** The store's daily cutoff: once it passes, the scheduler places tomorrow's orders and tomorrow can't change */
export async function storeCutoff(db: Db, storeId: string) {
  const store = await db.store.findUniqueOrThrow({ where: { id: storeId }, select: { subscriptionCutoffTime: true } });
  return store.subscriptionCutoffTime;
}

/** The first delivery date a change still reaches: tomorrow before the cutoff, the day after once it has passed */
export function firstOpenDay(cutoff: string, now = currentISTTime()): Date {
  const day = tomorrowIST();
  if (now >= cutoff) day.setUTCDate(day.getUTCDate() + 1);
  return day;
}

/** Refuses a change to a day whose order is already placed (or in the past), instead of accepting it and ignoring it */
export function assertOpen(cutoff: string, date: Date) {
  const open = firstOpenDay(cutoff);
  if (date >= open) return;
  const why = date < tomorrowIST() ? "That date has passed" : "Tomorrow's order is already placed";
  throw Object.assign(new Error(`${why}. Changes can start from ${formatDate(open)}.`), { statusCode: 400 });
}

/**
 * The next delivery date for a new or changed schedule. It starts on the first open day and after any order already
 * placed for the subscription, so a schedule changed after the cutoff never orders (and charges) tomorrow twice.
 */
export async function scheduleStart(db: Db, sub: { id?: string; storeId: string }, frequency: string, days: number[], from?: Date) {
  const open = firstOpenDay(await storeCutoff(db, sub.storeId));
  const placed = sub.id
    ? await db.order.findFirst({ where: { subscriptionId: sub.id, status: { not: "CANCELLED" }, scheduledDate: { gte: tomorrowIST() } }, orderBy: { scheduledDate: "desc" }, select: { scheduledDate: true } })
    : null;
  // calculateNextDeliveryDate returns the first delivery day after the date it's given. After an order already placed,
  // alternate-day and fortnightly schedules keep their gap from it (the next is 2 days, or over a week, later)
  const gap = frequency === "ALTERNATE_DAYS" ? 1 : frequency === "BIWEEKLY" ? 7 : 0;
  const candidates = [new Date(open.getTime() - 86_400_000), from, placed?.scheduledDate && new Date(placed.scheduledDate.getTime() + gap * 86_400_000)];
  const base = candidates.reduce<Date>((latest, d) => (d && d > latest ? d : latest), candidates[0]!);
  return calculateNextDeliveryDate(frequency, days, base);
}
