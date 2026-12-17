import { moneyBack, POINT_PAISE, pointsBack } from "../shared/points"
import type { MoneyRequest, PendingMoney, Refund } from "../shared/refunds"
import type { Db } from "./db"
import { checkRefund, checkUndo, saveRefund, undoReturn, type Approved } from "./refunds"
import { InvalidSaleError } from "./sales"

const KEY = "pending_money"

/** Also who it was: after a restart someone else may be logged in when it is confirmed */
interface Waiting extends PendingMoney {
  by?: Approved
}

/**
 * Money moved by hand (UPI, card, or taken back for an undo) is approved first and kept here until the cashier says
 * it has moved. If the POS stops in between, it asks at the next start, so the money is never forgotten or paid twice.
 */
export function approveMoney(db: Db, request: MoneyRequest, counterCode: string, now = new Date(), by?: Approved): void {
  if (pendingMoney(db)) throw new InvalidSaleError("An earlier refund still needs an answer: switch cashier (F7), log in again, and it will ask")
  const pending: Waiting = { by, request, approvedAt: now.toISOString(), ...amount(db, request, counterCode, now) }
  db.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(KEY, JSON.stringify(pending))
}

function amount(db: Db, request: MoneyRequest, counterCode: string, now: Date): { invoiceNo: string; paise: number } {
  if (request.action === "undo") {
    const { bill, refund } = checkUndo(db, request.input, now)
    return { invoiceNo: bill.invoiceNo, paise: moneyBack(refund) }
  }
  // only the money is sent; what was paid in points goes back as points
  const { bill, totals } = checkRefund(db, request.input, counterCode, now)
  return { invoiceNo: bill.invoiceNo, paise: totals.payablePaise - pointsBack(bill, totals.payablePaise, request.input.kind) * POINT_PAISE }
}

export function pendingMoney(db: Db): Waiting | null {
  const row = db.prepare("SELECT value FROM settings WHERE key = ?").get(KEY) as { value: string } | undefined
  return row ? (JSON.parse(row.value) as Waiting) : null
}

/** The money didn't move: nothing is saved. */
export function dropMoney(db: Db): void {
  db.prepare("DELETE FROM settings WHERE key = ?").run(KEY)
}

/** The money moved. The day it was approved decides whether it was allowed, so midnight or a power cut can't refuse it. */
export function confirmMoney(db: Db, counterCode: string, now = new Date()): Refund {
  return db.transaction(() => {
    const pending = pendingMoney(db)
    if (!pending) throw new InvalidSaleError("Nothing is waiting: start again from Past bills (F8)")
    const { request, by } = pending
    const approvedAt = new Date(pending.approvedAt)
    dropMoney(db)
    return request.action === "undo" ? undoReturn(db, request.input, now, approvedAt, by) : saveRefund(db, request.input, counterCode, now, approvedAt, by)
  })()
}
