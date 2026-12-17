import { billTotals, financialYearCode } from "./billing"
import type { PaymentMethod } from "./payments"
import type { BillTotals, CartLine, SavedBill } from "./types"
import { pieces } from "./weight"

/** return: some or all items came back, on a credit note. cancel: the whole bill was a mistake, same day only. */
export type RefundKind = "return" | "cancel"

/** What needs a reason and the manager PIN. undo: a return was a mistake, so its money comes back. */
export type ApprovalKind = RefundKind | "undo"

export interface RefundLine {
  /** The line on the bill, from 1 */
  lineNo: number
  qty: number
}

export interface RefundInput {
  saleId: string
  kind: RefundKind
  /** Ignored for a cancelled bill: everything on it goes back */
  lines: RefundLine[]
  method: PaymentMethod
  reason: string
}

export interface UndoInput {
  saleId: string
  refundId: string
  /** How the customer gave the money back */
  method: PaymentMethod
  reason: string
}

/** Money the cashier moves by hand, once the manager has approved it */
export type MoneyRequest = { action: "refund"; input: RefundInput } | { action: "undo"; input: UndoInput }

export interface PendingMoney {
  request: MoneyRequest
  approvedAt: string
  invoiceNo: string
  paise: number
}

export interface RefundUndo {
  id: string
  createdAt: string
  reason: string
  method: PaymentMethod
  printed: boolean
  by: string | null
  approvedBy: string | null
}

export interface Refund {
  id: string
  kind: RefundKind
  /** Credit note number; a cancelled bill has none, as its own number is kept */
  number: string | null
  createdAt: string
  reason: string
  method: PaymentMethod
  /** payablePaise is what the items were paid: money, and pointsBack points */
  totals: BillTotals
  pointsBack: number
  lines: RefundLine[]
  printed: boolean
  /** Who made it, and the manager who approved; null on those from before there were logins */
  by: string | null
  approvedBy: string | null
  /** Set when this return was a mistake: it no longer counts */
  undo: RefundUndo | null
}

export const REASONS: Record<ApprovalKind, string[]> = {
  return: ["Damaged or expired", "Wrong item", "Customer changed mind", "Other reason"],
  cancel: ["Wrong items on the bill", "Billed twice", "Customer left without buying", "Other reason"],
  undo: ["Wrong item chosen", "Wrong quantity", "Customer kept the item", "Other reason"],
}

export const refundName = (refund: Refund, bill: Pick<SavedBill, "invoiceNo">): string =>
  !refund.number ? `Cancellation of ${bill.invoiceNo}` : refund.undo ? `Cancelled credit note ${refund.number}` : `Credit note ${refund.number}`

/** Refunds that still count */
const standing = (bill: Pick<SavedBill, "refunds">): Refund[] => bill.refunds.filter((r) => !r.undo)

/**
 * The return that can be undone now: the latest one, made today. An earlier one waits until the later ones are
 * undone, because each refund was worked out on top of those before it.
 */
export function undoableReturn(bill: SavedBill, now = new Date()): Refund | null {
  const latest = standing(bill).at(-1)
  return latest?.kind === "return" && new Date(latest.createdAt).toDateString() === now.toDateString() ? latest : null
}

/** How many of each bill line were returned already, in the order of the bill. */
export function returnedQty(bill: Pick<SavedBill, "lines" | "refunds">): number[] {
  return bill.lines.map((_, i) =>
    standing(bill).flatMap((r) => r.lines).filter((l) => l.lineNo === i + 1).reduce((sum, l) => sum + l.qty, 0))
}

const withQty = (lines: CartLine[], qty: number[]) => lines.map((line, i) => ({ ...line, qty: qty[i] }))

/**
 * Totals of returning `now` of each line after `before` were returned: the difference between the two
 * running totals. However a bill is split over returns, they add up to exactly what it cost, rounding included.
 */
export function refundTotals(lines: CartLine[], before: number[], now: number[]): BillTotals {
  const earlier = billTotals(withQty(lines, before))
  const after = billTotals(withQty(lines, now.map((qty, i) => qty + before[i])))
  const names = Object.keys(after) as (keyof BillTotals)[]
  const difference = Object.fromEntries(names.map((name) => [name, after[name] - earlier[name]])) as unknown as BillTotals
  // part of a weighed line is still one item coming back
  return { ...difference, itemCount: lines.reduce((sum, l, i) => sum + pieces(l.product, now[i]), 0) }
}

/** Why this can't be done to the bill, or null when it can. Checked on screen and again when saved. */
export function refundProblem(bill: SavedBill, kind: RefundKind, now = new Date()): string | null {
  if (bill.cancelled) return "This bill is cancelled"
  if (kind === "return") {
    const before = returnedQty(bill)
    return bill.lines.some((line, i) => line.qty > before[i]) ? null : "Everything on this bill has been returned"
  }
  if (standing(bill).length > 0) return "Some items were returned, so it can't be cancelled. Return the rest instead (F6, then A)"
  if (new Date(bill.createdAt).toDateString() !== now.toDateString()) return "Only today's bills can be cancelled. Return the items instead"
  return null
}

/** Whole days between the sale and now, by the calendar */
export function daysSince(createdAt: string, now = new Date()): number {
  const midnight = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())
  return Math.round((midnight(now) - midnight(new Date(createdAt))) / 86_400_000)
}

/** Credit notes have their own numbers, at most 16 characters like bills, e.g. "C1/CN2627/0001". */
export const creditNoteSeries = (counterCode: string, date: Date): string => `${counterCode}/CN${financialYearCode(date)}`

export function creditNoteNumber(series: string, seq: number): string {
  const number = `${series}/${String(seq).padStart(4, "0")}`
  if (number.length > 16) throw new RangeError(`Credit note number too long: ${number}`)
  return number
}
