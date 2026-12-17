import { earnedOn, moneyBack, POINT_PAISE, spendProblem, type BillPoints, type PointsRules } from "../shared/points"
import type { Refund } from "../shared/refunds"
import type { SavedBill } from "../shared/types"
import type { Db } from "./db"
import { InvalidSaleError } from "./sales"

type Kind = "earn" | "spend" | "unearn" | "unspend"

interface Entry {
  phone: string
  kind: Kind
  points: number
  saleId: string
  refundId?: string
  undoId?: string
  at: string
}

function add(db: Db, e: Entry): void {
  if (e.points === 0) return
  db.prepare("INSERT INTO points_entries (phone, kind, points, sale_id, refund_id, undo_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .run(e.phone, e.kind, e.points, e.saleId, e.refundId ?? null, e.undoId ?? null, e.at)
}

/** A customer's balance on this counter: the sum of every change */
export const balanceOf = (db: Db, phone: string): number =>
  db.prepare("SELECT COALESCE(SUM(points), 0) FROM points_entries WHERE phone = ?").pluck().get(phone) as number

/** Throws when the points can't be spent on this bill */
export function checkSpend(db: Db, phone: string | null, points: number, payablePaise: number, rules: PointsRules): void {
  if (points === 0) return
  if (!phone) throw new InvalidSaleError("Points need the customer's phone (F3)")
  const problem = spendProblem(points, balanceOf(db, phone), payablePaise, rules)
  if (problem) throw new InvalidSaleError(problem)
}

/** Spends and earns on a new bill, inside its transaction; earns only on what was paid in money */
export function pointsOnSale(db: Db, saleId: string, phone: string, spent: number, payablePaise: number, rules: PointsRules, at: string): BillPoints {
  const earned = rules.on ? earnedOn(payablePaise - spent * POINT_PAISE, rules.perHundred) : 0
  add(db, { phone, kind: "spend", points: -spent, saleId, at })
  add(db, { phone, kind: "earn", points: earned, saleId, at })
  const balance = balanceOf(db, phone)
  db.prepare("UPDATE sales SET points_spent = ?, points_earned = ?, points_balance = ? WHERE id = ?").run(spent, earned, balance, saleId)
  return { spent, earned, balance }
}

/** A return or cancel gives back its points and takes back what its money had earned */
export function pointsOnRefund(db: Db, bill: SavedBill, refund: Refund, at: string): void {
  if (!bill.customer || !bill.points) return
  const base = { phone: bill.customer.phone, saleId: bill.id, refundId: refund.id, at }
  add(db, { ...base, kind: "unspend", points: refund.pointsBack })
  const paid = bill.totals.payablePaise - bill.points.spent * POINT_PAISE
  const kept = paid - [...bill.refunds.filter((r) => !r.undo), refund].reduce((sum, r) => sum + moneyBack(r), 0)
  const target = paid > 0 ? Math.floor((bill.points.earned * Math.max(0, kept)) / paid) : 0
  const now = db.prepare("SELECT COALESCE(SUM(points), 0) FROM points_entries WHERE sale_id = ? AND kind IN ('earn', 'unearn')").pluck().get(bill.id) as number
  add(db, { ...base, kind: "unearn", points: Math.min(0, target - now) })
}

/** Undoing a return puts its points changes back the way they were */
export function pointsOnUndo(db: Db, refundId: string, undoId: string, at: string): void {
  const rows = db.prepare("SELECT phone, kind, points, sale_id AS saleId FROM points_entries WHERE refund_id = ? AND undo_id IS NULL").all(refundId) as Entry[]
  for (const row of rows) add(db, { ...row, points: -row.points, refundId, undoId, at })
}
