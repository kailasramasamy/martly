import { clockStatus, type ClockStatus } from "../shared/clock"
import type { Db } from "./db"

export class ClockError extends Error {}

/** The latest moment anything was written down on this counter */
function lastRecordAt(db: Db): Date | null {
  const latest = db.prepare(`SELECT MAX(t) FROM (
      SELECT MAX(created_at) AS t FROM sales UNION ALL SELECT MAX(created_at) FROM refunds
      UNION ALL SELECT MAX(created_at) FROM refund_undos UNION ALL SELECT MAX(created_at) FROM cash_movements
      UNION ALL SELECT MAX(opened_at) FROM shifts UNION ALL SELECT MAX(closed_at) FROM shifts)`).pluck().get() as string | null
  return latest ? new Date(latest) : null
}

export const counterClock = (db: Db, now = new Date()): ClockStatus => clockStatus(now, lastRecordAt(db))

/** Before anything with a date and a number is saved: bills, returns, cash and shifts */
export function requireClock(db: Db, now = new Date()): void {
  const { problem } = counterClock(db, now)
  if (problem) throw new ClockError(problem)
}
