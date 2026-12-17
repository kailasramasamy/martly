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
    `SELECT st.name, SUM(x.bills) AS billCount, SUM(x.sold) AS soldPaise, SUM(x.back) AS givenBackPaise FROM (
       SELECT s.staff_id, 1 AS bills, s.payable_paise AS sold, 0 AS back FROM sales s WHERE ${where("s")}
       UNION ALL SELECT r.staff_id, 0, 0, r.refund_paise FROM refunds r WHERE ${where("r")}
       UNION ALL SELECT u.staff_id, 0, 0, -r.refund_paise FROM refund_undos u JOIN refunds r ON r.id = u.refund_id WHERE ${where("u")}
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
    `SELECT COALESCE(p.unlisted_code, p.id) AS productId, ${TYPED_NAME} AS name, SUM(x.qty) AS qty, SUM(x.qty * x.price_paise) AS paise FROM (
       SELECT l.product_id, l.qty, l.price_paise FROM sale_lines l JOIN sales s ON s.id = l.sale_id WHERE ${where("s")}
       UNION ALL SELECT l.product_id, -rl.qty, l.price_paise FROM refund_lines rl JOIN refunds r ON r.id = rl.refund_id
         JOIN sale_lines l ON l.sale_id = r.sale_id AND l.line_no = rl.line_no WHERE ${where("r")}
       UNION ALL SELECT l.product_id, rl.qty, l.price_paise FROM refund_undos u JOIN refunds r ON r.id = u.refund_id
         JOIN refund_lines rl ON rl.refund_id = r.id JOIN sale_lines l ON l.sale_id = r.sale_id AND l.line_no = rl.line_no WHERE ${where("u")}
     ) x JOIN products p ON p.id = x.product_id GROUP BY productId HAVING SUM(x.qty) > 0 ORDER BY name`,
  ).all({ ...params, noName: DEFAULT_NAME }) as ItemSold[]
}

/** What this counter sold over some days. */
export function salesReport(db: Db, days: Days, now = new Date()): SalesReport {
  const scope = scopeOf(days)
  const items = itemsOf(db, scope)
  const top = (by: "qty" | "paise") => [...items].sort((a, b) => b[by] - a[by]).slice(0, TOP_ITEMS)
  return {
    ...moneyTotals(db, scope), days, madeAt: now.toISOString(),
    people: peopleOf(db, scope), hours: hoursOf(db, scope), topByAmount: top("paise"), topByQty: top("qty"),
  }
}
