import { randomUUID } from "node:crypto"
import {
  countTotal, isCash, MOVEMENT_REASONS, movementTotal, NOTES,
  type ByMethod, type CashCount, type CashMovement, type CountResult, type MovementInput, type Shift, type ShiftReport,
} from "../shared/cash"
import type { PaymentMethod } from "../shared/payments"
import type { Stamp } from "../shared/staff"
import type { Db } from "./db"

export class ShiftError extends Error {}

interface ShiftRow {
  id: string
  staff_id: string
  staff_name: string
  opened_at: string
  opening_paise: number
  closed_at: string | null
  closed_by_name: string | null
  approved_by_name: string | null
  counted_paise: number | null
  counts: string
  printed_at: string | null
}

const SELECT = `SELECT sh.*, st.name AS staff_name, cl.name AS closed_by_name, ap.name AS approved_by_name
  FROM shifts sh JOIN staff st ON st.id = sh.staff_id
  LEFT JOIN staff cl ON cl.id = sh.closed_by LEFT JOIN staff ap ON ap.id = sh.approved_by`

const toShift = (r: ShiftRow): Shift => ({ id: r.id, staffId: r.staff_id, staffName: r.staff_name, openedAt: r.opened_at, openingPaise: r.opening_paise, isCounted: r.counts !== "[]" })

const openRow = (db: Db) => db.prepare(`${SELECT} WHERE sh.closed_at IS NULL`).get() as ShiftRow | undefined

/** One drawer, so one open shift. */
export function openShift(db: Db): Shift | null {
  const row = openRow(db)
  return row ? toShift(row) : null
}

function addEvent(db: Db, kind: string, payload: object, at: string): void {
  db.prepare("INSERT INTO outbox (event_id, kind, payload, created_at) VALUES (?, ?, ?, ?)").run(randomUUID(), kind, JSON.stringify(payload), at)
}

export function startShift(db: Db, staffId: string, openingPaise: number, now = new Date()): void {
  if (!isCash(openingPaise)) throw new ShiftError("Enter the cash in the drawer")
  const open = openRow(db)
  if (open) throw new ShiftError(`${open.staff_name}'s shift is still open`)
  const id = randomUUID()
  db.transaction(() => {
    db.prepare("INSERT INTO shifts (id, staff_id, opened_at, opening_paise) VALUES (?, ?, ?, ?)").run(id, staffId, now.toISOString(), openingPaise)
    addEvent(db, "shift.opened", { id, staffId, openingPaise, openedAt: now.toISOString() }, now.toISOString())
  })()
}

/** Cash put in or taken out that isn't a sale or refund. approvedBy: the manager, once the cash has been counted. */
export function moveCash(db: Db, input: MovementInput, { staffId, shiftId }: Stamp, approvedBy: string | null = null, now = new Date()): CashMovement {
  const { kind, amountPaise, reason } = input
  if (!isCash(amountPaise) || amountPaise === 0) throw new ShiftError("Enter an amount")
  if (!MOVEMENT_REASONS[kind].includes(reason)) throw new ShiftError("Choose a reason")
  const id = randomUUID()
  const createdAt = now.toISOString()
  db.transaction(() => {
    db.prepare("INSERT INTO cash_movements (id, shift_id, staff_id, kind, amount_paise, reason, created_at, approved_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .run(id, shiftId, staffId, kind, amountPaise, reason, createdAt, approvedBy)
    addEvent(db, "cash.moved", { id, shiftId, staffId, approvedBy, kind, amountPaise, reason, createdAt }, createdAt)
  })()
  return cashMovement(db, id)
}

type MovementRow = Omit<CashMovement, "printed"> & { printedAt: string | null }

const SELECT_MOVEMENTS = `SELECT m.id, m.kind, m.amount_paise AS amountPaise, m.reason, m.created_at AS createdAt, m.printed_at AS printedAt,
  st.name AS staffName, ap.name AS approvedBy
  FROM cash_movements m JOIN staff st ON st.id = m.staff_id LEFT JOIN staff ap ON ap.id = m.approved_by`

const toMovement = ({ printedAt, ...row }: MovementRow): CashMovement => ({ ...row, printed: printedAt !== null })

export function cashMovement(db: Db, id: string): CashMovement {
  const row = db.prepare(`${SELECT_MOVEMENTS} WHERE m.id = ?`).get(id) as MovementRow | undefined
  if (!row) throw new ShiftError("This cash slip is not on this counter")
  return toMovement(row)
}

export function cashMovements(db: Db, shiftId: string): CashMovement[] {
  return (db.prepare(`${SELECT_MOVEMENTS} WHERE m.shift_id = ? ORDER BY m.rowid`).all(shiftId) as MovementRow[]).map(toMovement)
}

const none = (): ByMethod => ({ cash: 0, upi: 0, card: 0 })

/** Cash is what was kept, not what was handed over: the bills' totals less their UPI and card parts. */
function salesOf(db: Db, shiftId: string): { billCount: number; sales: ByMethod } {
  const { n, total } = db.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(payable_paise), 0) AS total FROM sales WHERE shift_id = ?").get(shiftId) as { n: number; total: number }
  const parts = db
    .prepare(`SELECT p.method, SUM(p.amount_paise) AS paise FROM sale_payments p JOIN sales s ON s.id = p.sale_id
              WHERE s.shift_id = ? AND p.method <> 'cash' GROUP BY p.method`)
    .all(shiftId) as { method: PaymentMethod; paise: number }[]
  const sales = none()
  for (const { method, paise } of parts) sales[method] = paise
  sales.cash = total - sales.upi - sales.card
  return { billCount: n, sales }
}

/** Each refund or undo counts on the shift it was made in, whichever shift sold the items. */
function refundsOf(db: Db, shiftId: string): Pick<ShiftReport, "returns" | "cancelled" | "undone" | "refunds"> {
  const rows = db
    .prepare(`SELECT kind, method, COUNT(*) AS count, SUM(refund_paise) AS paise FROM refunds WHERE shift_id = ? GROUP BY kind, method
              UNION ALL SELECT 'undo', u.method, COUNT(*), SUM(r.refund_paise) FROM refund_undos u JOIN refunds r ON r.id = u.refund_id
              WHERE u.shift_id = ? GROUP BY u.method`)
    .all(shiftId, shiftId) as { kind: "return" | "cancel" | "undo"; method: PaymentMethod; count: number; paise: number }[]
  const refunds = none()
  const sum = { return: { count: 0, paise: 0 }, cancel: { count: 0, paise: 0 }, undo: { count: 0, paise: 0 } }
  for (const { kind, method, count, paise } of rows) {
    sum[kind].count += count
    sum[kind].paise += paise
    refunds[method] += kind === "undo" ? -paise : paise
  }
  return { returns: sum.return, cancelled: sum.cancel, undone: sum.undo, refunds }
}

function report(db: Db, row: ShiftRow): ShiftReport {
  const { billCount, sales } = salesOf(db, row.id)
  const given = refundsOf(db, row.id)
  const movements = cashMovements(db, row.id)
  return {
    ...toShift(row), closedAt: row.closed_at, closedBy: row.closed_by_name, approvedBy: row.approved_by_name, countedPaise: row.counted_paise,
    counts: JSON.parse(row.counts) as number[], billCount, sales, ...given, movements, printed: row.printed_at !== null,
    expectedPaise: row.opening_paise + sales.cash - given.refunds.cash + movementTotal(movements, "in") - movementTotal(movements, "out"),
  }
}

export function shiftReport(db: Db, id: string): ShiftReport | null {
  const row = db.prepare(`${SELECT} WHERE sh.id = ?`).get(id) as ShiftRow | undefined
  return row ? report(db, row) : null
}

/** Summaries that never came out, or else the latest one again. */
export function shiftsToPrint(db: Db): ShiftReport[] {
  const missed = db.prepare(`${SELECT} WHERE sh.closed_at IS NOT NULL AND sh.printed_at IS NULL ORDER BY sh.rowid`).all() as ShiftRow[]
  if (missed.length > 0) return missed.map((row) => report(db, row))
  const row = db.prepare(`${SELECT} WHERE sh.closed_at IS NOT NULL ORDER BY sh.rowid DESC LIMIT 1`).get() as ShiftRow | undefined
  return row ? [report(db, row)] : []
}

const requireOpen = (db: Db): ShiftRow => {
  const row = openRow(db)
  if (!row) throw new ShiftError("No shift is open")
  return row
}

const compare = (countedPaise: number, { expectedPaise }: ShiftReport, limitPaise: number): CountResult => {
  const differencePaise = countedPaise - expectedPaise
  return { countedPaise, expectedPaise, differencePaise, needsManager: Math.abs(differencePaise) > limitPaise }
}

/** The expected cash is told only once a count has been entered, and every count is kept. */
export function countShift(db: Db, count: CashCount, limitPaise: number): CountResult {
  const row = requireOpen(db)
  const valid = NOTES.every((note) => isCash(count.notes[note] ?? 0)) && isCash(count.coinsPaise) && isCash(countTotal(count))
  if (!valid) throw new ShiftError("Check the count: one of the numbers is too large")
  const counted = countTotal(count)
  db.prepare("UPDATE shifts SET counts = ? WHERE id = ?").run(JSON.stringify([...(JSON.parse(row.counts) as number[]), counted]), row.id)
  return compare(counted, report(db, row), limitPaise)
}

/** Closes the shift with its last count. Over the limit, short or extra, a manager has to accept it. */
export function closeShift(db: Db, closedBy: string, limitPaise: number, approve: () => string, now = new Date()): ShiftReport {
  const row = requireOpen(db)
  const counted = (JSON.parse(row.counts) as number[]).at(-1)
  if (counted === undefined) throw new ShiftError("Count the cash first")
  const result = compare(counted, report(db, row), limitPaise)
  const approvedBy = result.needsManager ? approve() : null
  return db.transaction(() => {
    db.prepare("UPDATE shifts SET closed_at = ?, closed_by = ?, approved_by = ?, counted_paise = ?, expected_paise = ? WHERE id = ?")
      .run(now.toISOString(), closedBy, approvedBy, counted, result.expectedPaise, row.id)
    const closed = shiftReport(db, row.id)
    if (!closed) throw new ShiftError("The shift is gone")
    addEvent(db, "shift.closed", closed, now.toISOString())
    return closed
  })()
}
