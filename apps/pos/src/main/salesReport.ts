import { dayStart, TOP_ITEMS, type Days, type HourSales, type ItemSold, type PersonSales, type SalesReport } from "../shared/salesReport"
import { DEFAULT_NAME } from "../shared/unlisted"
import type { Db } from "./db"
import { between, moneyTotals, type Scope } from "./totals"
import { TYPED_NAME } from "./unlisted"

export class SalesReportError extends Error {}

function scopeOf({ from, to }: Days): Scope {
  const first = dayStart(from)
  const last = dayStart(to)
  if (!first || !last || last < first) throw new SalesReportError("Choose the first and last day")
  return between(first, new Date(last.getFullYear(), last.getMonth(), last.getDate() + 1))
}

/** Each bill counts for who made it, and each refund for who gave the money back. */
function peopleOf(db: Db, { where, params }: Scope): PersonSales[] {
  return db.prepare(
    `SELECT st.name, SUM(x.bills) AS billCount, SUM(x.phones) AS phoneBills, SUM(x.sold) AS soldPaise, SUM(x.back) AS givenBackPaise FROM (
       SELECT s.staff_id, 1 AS bills, s.customer_phone IS NOT NULL AS phones, s.payable_paise AS sold, 0 AS back FROM sales s WHERE ${where("s")}
       UNION ALL SELECT r.staff_id, 0, 0, 0, r.refund_paise FROM refunds r WHERE ${where("r")}
       UNION ALL SELECT u.staff_id, 0, 0, 0, -r.refund_paise FROM refund_undos u JOIN refunds r ON r.id = u.refund_id WHERE ${where("u")}
     ) x LEFT JOIN staff st ON st.id = x.staff_id GROUP BY x.staff_id ORDER BY soldPaise DESC, st.name`,
  ).all(params) as PersonSales[]
}

function hoursOf(db: Db, { where, params }: Scope): HourSales[] {
  return db.prepare(
    `SELECT CAST(strftime('%H', s.created_at, 'localtime') AS INTEGER) AS hour, COUNT(*) AS billCount, SUM(s.payable_paise) AS paise
     FROM sales s WHERE ${where("s")} AND NOT EXISTS (SELECT 1 FROM refunds WHERE sale_id = s.id AND kind = 'cancel') GROUP BY hour ORDER BY hour`,
  ).all(params) as HourSales[]
}

/** Everything sold less what came back, at the bill's prices; an item that only came back isn't listed. One that isn't in the shop's list is known by its barcode. */
function itemsOf(db: Db, { where, params }: Scope): ItemSold[] {
  return db.prepare(
    `SELECT COALESCE(p.unlisted_code, p.id) AS productId, ${TYPED_NAME} AS name, x.by_weight AS byWeight, SUM(x.qty) AS qty,
       CAST(SUM(CASE WHEN x.by_weight THEN ROUND(x.qty * x.price_paise / 1000.0) ELSE x.qty * x.price_paise END) AS INTEGER) AS paise FROM (
       SELECT l.product_id, l.qty, l.price_paise, l.by_weight FROM sale_lines l JOIN sales s ON s.id = l.sale_id WHERE ${where("s")}
       UNION ALL SELECT l.product_id, -rl.qty, l.price_paise, l.by_weight FROM refund_lines rl JOIN refunds r ON r.id = rl.refund_id
         JOIN sale_lines l ON l.sale_id = r.sale_id AND l.line_no = rl.line_no WHERE ${where("r")}
       UNION ALL SELECT l.product_id, rl.qty, l.price_paise, l.by_weight FROM refund_undos u JOIN refunds r ON r.id = u.refund_id
         JOIN refund_lines rl ON rl.refund_id = r.id JOIN sale_lines l ON l.sale_id = r.sale_id AND l.line_no = rl.line_no WHERE ${where("u")}
     ) x JOIN products sold ON sold.id = x.product_id JOIN products p ON p.id = COALESCE(sold.second_of, sold.id) GROUP BY productId, x.by_weight HAVING SUM(x.qty) > 0 ORDER BY name`,
  ).all({ ...params, noName: DEFAULT_NAME }).map((r) => ({ ...(r as ItemSold), byWeight: (r as { byWeight: number }).byWeight === 1 }))
}

/** What this counter sold over some days. */
export function salesReport(db: Db, days: Days, now = new Date()): SalesReport {
  const scope = scopeOf(days)
  const items = itemsOf(db, scope)
  // a kilo ranks with a piece
  const sold = (i: ItemSold) => (i.byWeight ? i.qty / 1000 : i.qty)
  const top = (value: (item: ItemSold) => number) => [...items].sort((a, b) => value(b) - value(a)).slice(0, TOP_ITEMS)
  return {
    ...moneyTotals(db, scope), days, madeAt: now.toISOString(),
    people: peopleOf(db, scope), hours: hoursOf(db, scope), topByAmount: top((i) => i.paise), topByQty: top(sold),
  }
}
