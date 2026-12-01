import { todayIST } from "./timezone.js";

/**
 * Shared helpers for subscription delivery-date calculations.
 * Used by both the subscription routes and the scheduler plugin.
 *
 * All Date objects here represent UTC midnight for a given calendar date.
 * We use UTC methods (.getUTCDay(), .setUTCDate(), etc.) so behaviour is
 * identical regardless of the server's system timezone.
 */

export function calculateNextDeliveryDate(
  frequency: string,
  selectedDays: number[],
  fromDate?: Date,
): Date {
  // Without a start date, "today" is the day in India: right after midnight IST the UTC date is still yesterday's
  const base = fromDate ?? todayIST();
  const tomorrow = new Date(Date.UTC(
    base.getUTCFullYear(),
    base.getUTCMonth(),
    base.getUTCDate() + 1,
  ));

  if (frequency === "DAILY" || frequency === "ALTERNATE_DAYS") {
    return tomorrow;
  }

  if (frequency === "SPECIFIC_DAYS") {
    for (let i = 0; i < 7; i++) {
      const candidate = new Date(tomorrow);
      candidate.setUTCDate(candidate.getUTCDate() + i);
      if (selectedDays.includes(candidate.getUTCDay())) {
        return candidate;
      }
    }
  }

  if (frequency === "WEEKLY" || frequency === "BIWEEKLY") {
    // selectedDays[0] is target day of week (0-6)
    const targetDay = selectedDays[0] ?? 0;
    for (let i = 0; i < 7; i++) {
      const candidate = new Date(tomorrow);
      candidate.setUTCDate(candidate.getUTCDate() + i);
      if (candidate.getUTCDay() === targetDay) {
        return candidate;
      }
    }
  }

  if (frequency === "MONTHLY") {
    // selectedDays[0] is target day of month (1-28)
    const targetDate = selectedDays[0] ?? 1;
    const candidate = new Date(tomorrow);
    // If the target day this month is still in the future, use it
    if (candidate.getUTCDate() <= targetDate) {
      candidate.setUTCDate(targetDate);
      return candidate;
    }
    // Otherwise, move to the target day next month
    candidate.setUTCMonth(candidate.getUTCMonth() + 1);
    candidate.setUTCDate(targetDate);
    return candidate;
  }

  return tomorrow;
}

export function advanceNextDeliveryDate(
  current: Date,
  frequency: string,
  selectedDays: number[],
): Date {
  const next = new Date(current);

  if (frequency === "DAILY") {
    next.setUTCDate(next.getUTCDate() + 1);
    return next;
  }

  if (frequency === "ALTERNATE_DAYS") {
    next.setUTCDate(next.getUTCDate() + 2);
    return next;
  }

  if (frequency === "SPECIFIC_DAYS") {
    for (let i = 1; i <= 7; i++) {
      const candidate = new Date(current);
      candidate.setUTCDate(candidate.getUTCDate() + i);
      if (selectedDays.includes(candidate.getUTCDay())) {
        return candidate;
      }
    }
    next.setUTCDate(next.getUTCDate() + 1);
    return next;
  }

  if (frequency === "WEEKLY") {
    next.setUTCDate(next.getUTCDate() + 7);
    return next;
  }

  if (frequency === "BIWEEKLY") {
    next.setUTCDate(next.getUTCDate() + 14);
    return next;
  }

  if (frequency === "MONTHLY") {
    // Same day next month
    const targetDate = selectedDays[0] ?? next.getUTCDate();
    next.setUTCMonth(next.getUTCMonth() + 1);
    next.setUTCDate(targetDate);
    return next;
  }

  next.setUTCDate(next.getUTCDate() + 1);
  return next;
}

/**
 * The delivery dates from `from` to `to` (inclusive) as the scheduler will place them: stepping on from the
 * subscription's next delivery date, so previews agree with the orders.
 */
export function scheduledDates(next: Date, frequency: string, selectedDays: number[], from: Date, to: Date): Date[] {
  const dates: Date[] = [];
  let day = next;
  while (day < from) day = advanceNextDeliveryDate(day, frequency, selectedDays);
  while (day <= to) {
    dates.push(day);
    day = advanceNextDeliveryDate(day, frequency, selectedDays);
  }
  return dates;
}
