import type { ByMethod, MoneyTotals } from "../shared/cash"
import type { PaymentMethod } from "../shared/payments"
import { POINT_PAISE } from "../shared/points"
import type { Db } from "./db"

/** Which bills, refunds and undos are added up: `where` is a condition on one of those tables, by its alias */
export interface Scope {
  where: (table: string) => string
  params: Record<string, string>
}

export const inShift = (shiftId: string): Scope => ({ where: (t) => `${t}.shift_id = @shiftId`, params: { shiftId } })
/** From the first moment up to, not including, the second */
export const between = (from: Date, to: Date): Scope => ({
  where: (t) => `${t}.created_at >= @from AND ${t}.created_at < @to`, params: { from: from.toISOString(), to: to.toISOString() },
})

const none = (): ByMethod => ({ cash: 0, upi: 0, card: 0 })

/** Cash is what was kept, not what was handed over: the bills' totals less their UPI and card parts. */
function salesOf(db: Db, { where, params }: Scope): Pick<MoneyTotals, "billCount" | "phoneBills" | "sales"> & { pointsPaid: number } {
  const { n, total, phones, points } = db.prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(s.payable_paise), 0) AS total, COUNT(s.customer_phone) AS phones,
      COALESCE(SUM(s.points_spent), 0) * ${POINT_PAISE} AS points FROM sales s WHERE ${where("s")}`)
    .get(params) as { n: number; total: number; phones: number; points: number }
  const parts = db
    .prepare(`SELECT p.method, SUM(p.amount_paise) AS paise FROM sale_payments p JOIN sales s ON s.id = p.sale_id
              WHERE ${where("s")} AND p.method <> 'cash' GROUP BY p.method`)
    .all(params) as { method: PaymentMethod; paise: number }[]
  const sales = none()
  for (const { method, paise } of parts) sales[method] = paise
  sales.cash = total - points - sales.upi - sales.card
  return { billCount: n, phoneBills: phones, pointsPaid: points, sales }
}

/** Each refund or undo counts where and when it was made, whichever shift or day sold the items. */
function refundsOf(db: Db, { where, params }: Scope): Pick<MoneyTotals, "returns" | "cancelled" | "undone" | "refunds"> & { pointsBack: number } {
  const rows = db
    .prepare(`SELECT r.kind, r.method, COUNT(*) AS count, SUM(r.refund_paise) AS paise, SUM(r.points_back) * ${POINT_PAISE} AS points FROM refunds r
              WHERE ${where("r")} GROUP BY r.kind, r.method
              UNION ALL SELECT 'undo', u.method, COUNT(*), SUM(r.refund_paise), SUM(r.points_back) * ${POINT_PAISE} FROM refund_undos u JOIN refunds r ON r.id = u.refund_id
              WHERE ${where("u")} GROUP BY u.method`)
    .all(params) as { kind: "return" | "cancel" | "undo"; method: PaymentMethod; count: number; paise: number; points: number }[]
  const refunds = none()
  const sum = { return: { count: 0, paise: 0 }, cancel: { count: 0, paise: 0 }, undo: { count: 0, paise: 0 } }
  let pointsBack = 0
  for (const { kind, method, count, paise, points } of rows) {
    sum[kind].count += count
    sum[kind].paise += paise
    const sign = kind === "undo" ? -1 : 1
    refunds[method] += sign * (paise - points)
    pointsBack += sign * points
  }
  return { returns: sum.return, cancelled: sum.cancel, undone: sum.undo, refunds, pointsBack }
}

/** Money received and given back: the same rules for a shift's summary and for a period's sales. */
export function moneyTotals(db: Db, scope: Scope): MoneyTotals {
  const { pointsBack, ...refunds } = refundsOf(db, scope)
  const { pointsPaid, ...sales } = salesOf(db, scope)
  return { ...sales, ...refunds, points: { paid: pointsPaid, back: pointsBack } }
}
