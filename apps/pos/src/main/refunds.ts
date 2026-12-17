import { randomUUID } from "node:crypto"
import { creditNoteNumber, creditNoteSeries, REASONS, refundProblem, refundTotals, returnedQty, undoableReturn, type Refund, type RefundInput, type UndoInput } from "../shared/refunds"
import { moneyBack, pointsBack } from "../shared/points"
import { isCounterCode } from "../shared/settings"
import type { Stamp } from "../shared/staff"
import type { BillTotals, SavedBill } from "../shared/types"
import { qtyText } from "../shared/weight"
import { getBill } from "./bills"
import type { Db } from "./db"
import { pointsOnRefund, pointsOnUndo } from "./points"
import { listingOf } from "./products"
import { InvalidSaleError, nextInSeries } from "./sales"

/** Who made it, and the manager whose PIN allowed it */
export interface Approved extends Stamp {
  approvedBy: string
}

/** Units going back for each bill line, in the order of the bill. */
function quantities(bill: SavedBill, input: RefundInput): number[] {
  if (input.kind === "cancel") return bill.lines.map((l) => l.qty)
  const before = returnedQty(bill)
  const now = bill.lines.map(() => 0)
  for (const { lineNo, qty } of input.lines) {
    const line = bill.lines[lineNo - 1]
    if (!line || !Number.isInteger(qty) || qty <= 0) throw new InvalidSaleError("Choose the items and how many came back")
    now[lineNo - 1] += qty
    const left = line.qty - before[lineNo - 1]
    if (now[lineNo - 1] > left) throw new InvalidSaleError(`Only ${qtyText(line.product, left)} of ${line.product.name} can be returned`)
  }
  if (now.every((qty) => qty === 0)) throw new InvalidSaleError("Choose the items and how many came back")
  return now
}

/** The refund worked out, or the reason it can't be made, thrown. Saves nothing. */
export function checkRefund(db: Db, input: RefundInput, counterCode: string, now = new Date()): { bill: SavedBill; qty: number[]; totals: BillTotals } {
  if (!isCounterCode(counterCode)) throw new InvalidSaleError("This counter has no code yet: set it in Settings (F11)")
  if (!REASONS[input.kind].includes(input.reason)) throw new InvalidSaleError("Choose a reason")
  const bill = getBill(db, input.saleId)
  if (!bill) throw new InvalidSaleError("Bill not found")
  const problem = refundProblem(bill, input.kind, now)
  if (problem) throw new InvalidSaleError(problem)
  const qty = quantities(bill, input)
  return { bill, qty, totals: refundTotals(bill.lines, returnedQty(bill), qty) }
}

/**
 * Saves a return (with its credit note number) or a cancelled bill, and a sync event, in one transaction.
 * approvedAt: when it was allowed, if the money had to be moved before it could be saved.
 */
export function saveRefund(db: Db, input: RefundInput, counterCode: string, now = new Date(), approvedAt = now, by?: Approved): Refund {
  return db.transaction(() => {
    const { bill, qty, totals } = checkRefund(db, input, counterCode, approvedAt)
    const series = creditNoteSeries(counterCode, now)
    const refund: Refund = {
      id: randomUUID(),
      kind: input.kind,
      number: input.kind === "return" ? creditNoteNumber(series, nextInSeries(db, series)) : null,
      createdAt: now.toISOString(),
      reason: input.reason,
      method: input.method,
      totals,
      pointsBack: pointsBack(bill, totals.payablePaise, input.kind),
      lines: qty.map((q, i) => ({ lineNo: i + 1, qty: q })).filter((l) => l.qty > 0),
      printed: false,
      by: staffName(db, by?.staffId),
      approvedBy: staffName(db, by?.approvedBy),
      undo: null,
    }
    insertRefund(db, bill, refund, by)
    pointsOnRefund(db, bill, refund, refund.createdAt)
    return refund
  })()
}

/** The return to undo, or the reason it can't be undone, thrown. Saves nothing. */
export function checkUndo(db: Db, { saleId, refundId, reason }: UndoInput, now = new Date()): { bill: SavedBill; refund: Refund } {
  if (!REASONS.undo.includes(reason)) throw new InvalidSaleError("Choose a reason")
  const bill = getBill(db, saleId)
  const refund = bill && undoableReturn(bill, now)
  if (!refund || refund.id !== refundId) throw new InvalidSaleError("Only today's latest return on a bill can be undone")
  return { bill, refund }
}

/** Undoes a return made by mistake: its items count as sold again and can be returned again. */
export function undoReturn(db: Db, input: UndoInput, now = new Date(), approvedAt = now, by?: Approved): Refund {
  const { saleId, refundId, method, reason } = input
  return db.transaction(() => {
    const { refund } = checkUndo(db, input, approvedAt)
    const undo = { id: randomUUID(), createdAt: now.toISOString(), reason, method, printed: false, by: staffName(db, by?.staffId), approvedBy: staffName(db, by?.approvedBy) }
    db.prepare("INSERT INTO refund_undos (id, refund_id, created_at, reason, method, staff_id, shift_id, approved_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .run(undo.id, refundId, undo.createdAt, reason, method, ...stampColumns(by))
    pointsOnUndo(db, refundId, undo.id, undo.createdAt)
    const payload = { id: undo.id, refundId, saleId, number: refund.number, createdAt: undo.createdAt, reason, method, amountPaise: moneyBack(refund), pointsBack: refund.pointsBack, ...by }
    db.prepare("INSERT INTO outbox (event_id, kind, payload, created_at) VALUES (?, 'return.undone', ?, ?)")
      .run(randomUUID(), JSON.stringify(payload), undo.createdAt)
    return { ...refund, undo }
  })()
}

const staffName = (db: Db, id?: string): string | null =>
  id === undefined ? null : (db.prepare("SELECT name FROM staff WHERE id = ?").pluck().get(id) as string)

const stampColumns = (by?: Approved) => [by?.staffId ?? null, by?.shiftId ?? null, by?.approvedBy ?? null]

function insertRefund(db: Db, bill: SavedBill, refund: Refund, by?: Approved): void {
  const { id, kind, number, createdAt, reason, method, totals: t, lines, pointsBack: points } = refund
  db.prepare(
    `INSERT INTO refunds (id, sale_id, kind, number, created_at, reason, method, item_count, gross_paise, taxable_paise,
       cgst_paise, sgst_paise, round_off_paise, refund_paise, staff_id, shift_id, approved_by, discount_paise, points_back) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, bill.id, kind, number, createdAt, reason, method, t.itemCount, t.grossPaise, t.taxablePaise,
    t.cgstPaise, t.sgstPaise, t.roundOffPaise, t.payablePaise, ...stampColumns(by), t.discountPaise, refund.pointsBack)
  const insertLine = db.prepare("INSERT INTO refund_lines (refund_id, line_no, qty) VALUES (?, ?, ?)")
  lines.forEach((l) => insertLine.run(id, l.lineNo, l.qty))
  const payload = {
    ...by, id, saleId: bill.id, invoiceNo: bill.invoiceNo, number, createdAt, reason, method, totals: t, pointsBack: points,
    lines: lines.map((l) => {
      const { id: productId, byWeight } = bill.lines[l.lineNo - 1].product
      return { ...l, productId, byWeight, listingId: listingOf(db, productId) }
    }),
  }
  db.prepare("INSERT INTO outbox (event_id, kind, payload, created_at) VALUES (?, ?, ?, ?)")
    .run(randomUUID(), kind === "cancel" ? "sale.cancelled" : "sale.returned", JSON.stringify(payload), createdAt)
}
