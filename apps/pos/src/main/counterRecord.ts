import type { BillChangeInput, CounterRecord, RecordEntry, RecordTotals, ShiftChanges } from "../shared/counterRecord"
import type { Db } from "./db"
import { openShift } from "./shifts"

export class RecordError extends Error {}

const KINDS = new Set(["removed", "lowered", "cleared"])
/** The counter's day runs from 5 a.m. to 5 a.m., as its logins do */
const DAY_STARTS_HOURS = 5

/** The drawer opened from F6 with no sale; kept with the open shift, or the next one when none is open yet */
export function noteNoSale(db: Db, staffId: string, reason: string, approvedBy: string | null, now = new Date()): void {
  db.prepare("INSERT INTO drawer_openings (staff_id, shift_id, place, reason, approved_by, opened_at) VALUES (?, ?, 'no-sale', ?, ?, ?)")
    .run(staffId, openShift(db)?.id ?? null, reason, approvedBy, now.toISOString())
}

/** Something came off a bill before it was paid */
export function noteBillChange(db: Db, staffId: string, input: BillChangeInput, now = new Date()): void {
  if (!KINDS.has(input.kind) || !Number.isInteger(input.amountPaise) || input.amountPaise < 0) throw new RecordError("That change can't be kept")
  db.prepare("INSERT INTO bill_changes (kind, staff_id, shift_id, what, qty_text, amount_paise, at) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .run(input.kind, staffId, openShift(db)?.id ?? null, input.what.slice(0, 120), input.qtyText.slice(0, 20), input.amountPaise, now.toISOString())
}

/** "2026-12-17" as the counter's day, in this computer's time */
function dayRange(day: string): [string, string] {
  const [y, m, d] = day.split("-").map(Number)
  if (!y || !m || !d) throw new RecordError("Choose a day")
  const from = new Date(y, m - 1, d, DAY_STARTS_HOURS)
  const to = new Date(y, m - 1, d + 1, DAY_STARTS_HOURS)
  return [from.toISOString(), to.toISOString()]
}

const ENTRIES = `
  SELECT c.kind, c.at, s.name AS staffName, c.what, c.qty_text AS qtyText, c.amount_paise AS amountPaise, NULL AS approvedBy
    FROM bill_changes c JOIN staff s ON s.id = c.staff_id WHERE c.at >= @from AND c.at < @to
  UNION ALL
  SELECT 'no-sale', o.opened_at, s.name, o.reason, '', 0, a.name
    FROM drawer_openings o JOIN staff s ON s.id = o.staff_id LEFT JOIN staff a ON a.id = o.approved_by
    WHERE o.place = 'no-sale' AND o.opened_at >= @from AND o.opened_at < @to
  ORDER BY 2 DESC`

/** A day of the counter's record, newest first, with each person's totals */
export function counterRecord(db: Db, day: string): CounterRecord {
  const [from, to] = dayRange(day)
  const entries = db.prepare(ENTRIES).all({ from, to }) as RecordEntry[]
  return { entries, totals: totalsOf(entries) }
}

function totalsOf(entries: RecordEntry[]): RecordTotals[] {
  const by = new Map<string, RecordTotals>()
  for (const e of entries) {
    const t = by.get(e.staffName) ?? { staffName: e.staffName, takenOff: 0, takenOffPaise: 0, cleared: 0, clearedPaise: 0, noSale: 0 }
    if (e.kind === "cleared") {
      t.cleared++
      t.clearedPaise += e.amountPaise
    } else if (e.kind === "no-sale") t.noSale++
    else {
      t.takenOff++
      t.takenOffPaise += e.amountPaise
    }
    by.set(e.staffName, t)
  }
  return [...by.values()].sort((a, b) => a.staffName.localeCompare(b.staffName))
}

/** For the shift's summary */
export function shiftChanges(db: Db, shiftId: string): ShiftChanges {
  const sum = (kinds: string) => db.prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(amount_paise), 0) AS paise FROM bill_changes WHERE shift_id = ? AND kind IN (${kinds})`).get(shiftId) as { n: number; paise: number }
  const off = sum("'removed', 'lowered'")
  const cleared = sum("'cleared'")
  return {
    noSale: db.prepare("SELECT COUNT(*) FROM drawer_openings WHERE shift_id = ? AND place = 'no-sale'").pluck().get(shiftId) as number,
    takenOff: off.n, takenOffPaise: off.paise, cleared: cleared.n, clearedPaise: cleared.paise,
  }
}
