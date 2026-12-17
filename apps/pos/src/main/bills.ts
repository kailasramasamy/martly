import { MAX_BILLS, parseBillQuery, type BillQuery } from "../shared/billSearch"
import type { Payment, PaymentMethod } from "../shared/payments"
import type { Refund, RefundKind, RefundLine } from "../shared/refunds"
import type { BillSummary, SavedBill } from "../shared/types"
import type { Db } from "./db"

/** Older unprinted bills are still in the list, but no longer brought up when the POS starts */
const REMIND_DAYS = 2

interface SaleRow {
  id: string
  buyer_gstin: string | null
  buyer_name: string | null
  buyer_address: string | null
  customer_phone: string | null
  customer_name: string | null
  points_spent: number
  points_earned: number
  points_balance: number | null
  discount_paise: number
  invoice_no: string
  created_at: string
  gross_paise: number
  taxable_paise: number
  cgst_paise: number
  sgst_paise: number
  round_off_paise: number
  payable_paise: number
  printed_at: string | null
  item_count: number
  methods: string | null
  cashier: string | null
  cancelled: number
  returned_paise: number
}

const SELECT_SALES = `SELECT s.*,
  (SELECT name FROM staff WHERE id = s.staff_id) AS cashier,
  (SELECT COALESCE(SUM(CASE WHEN by_weight THEN 1 ELSE qty END), 0) FROM sale_lines WHERE sale_id = s.id) AS item_count,
  (SELECT group_concat(method) FROM (SELECT DISTINCT method FROM sale_payments WHERE sale_id = s.id ORDER BY part_no)) AS methods,
  EXISTS (SELECT 1 FROM refunds WHERE sale_id = s.id AND kind = 'cancel') AS cancelled,
  (SELECT COALESCE(SUM(refund_paise), 0) FROM refunds WHERE sale_id = s.id AND kind = 'return'
    AND id NOT IN (SELECT refund_id FROM refund_undos)) AS returned_paise
  FROM sales s`

const toSummary = (r: SaleRow): BillSummary => ({
  id: r.id,
  invoiceNo: r.invoice_no,
  createdAt: r.created_at,
  payablePaise: r.payable_paise,
  itemCount: r.item_count,
  methods: (r.methods?.split(",") ?? []) as PaymentMethod[],
  printed: r.printed_at !== null,
  cashier: r.cashier,
  cancelled: r.cancelled === 1,
  returnedPaise: r.returned_paise,
})

const escapeLike = (text: string) => text.replace(/[\\%_]/g, "\\$&")

function where(query: BillQuery): { sql: string; params: (string | number)[] } {
  switch (query.kind) {
    case "any":
      return { sql: "1", params: [] }
    case "day":
      return { sql: "s.created_at >= ? AND s.created_at < ?", params: [query.from.toISOString(), query.to.toISOString()] }
    case "amount":
      return { sql: "s.payable_paise = ?", params: [query.paise] }
    case "phone":
      return { sql: "s.customer_phone = ?", params: [query.phone] }
    case "digits":
      return { sql: "(s.invoice_no LIKE ? OR s.payable_paise = ?)", params: [`%${query.digits}`, query.paise] }
    case "billNo":
      return {
        sql: "(s.invoice_no LIKE ? ESCAPE '\\' OR EXISTS (SELECT 1 FROM refunds WHERE sale_id = s.id AND number LIKE ? ESCAPE '\\'))",
        params: [`%${escapeLike(query.text)}%`, `%${escapeLike(query.text)}%`],
      }
  }
}

/** Saved bills, newest first. For plain digits the bill with exactly that number comes first. */
export function listBills(db: Db, search: string): BillSummary[] {
  const query = parseBillQuery(search)
  const { sql, params } = where(query)
  const exactNo = query.kind === "digits" ? Number(query.digits) : -1
  const rows = db
    .prepare(
      `${SELECT_SALES} WHERE ${sql}
       ORDER BY CAST(substr(s.invoice_no, -6) AS INTEGER) = ? DESC, s.created_at DESC, s.rowid DESC LIMIT ?`,
    )
    .all(...params, exactNo, query.kind === "day" ? -1 : MAX_BILLS) as SaleRow[]
  return rows.map(toSummary)
}

interface LineRow {
  product_id: string
  qty: number
  price_paise: number
  barcode: string
  name: string
  name_ta: string | null
  hsn: string
  gst_rate: number | null
  by_weight: number
  mrp_paise: number | null
  discount_paise: number
}

/** A bill as it was sold: names, GST rates and prices come from the bill, not from today's product list. */
export function getBill(db: Db, id: string): SavedBill | null {
  const row = db.prepare(`${SELECT_SALES} WHERE s.id = ?`).get(id) as SaleRow | undefined
  if (!row) return null
  const lines = db.prepare("SELECT * FROM sale_lines WHERE sale_id = ? ORDER BY line_no").all(id) as LineRow[]
  const payments = db
    .prepare("SELECT method, amount_paise AS amountPaise, reference FROM sale_payments WHERE sale_id = ? ORDER BY part_no")
    .all(id) as (Omit<Payment, "reference"> & { reference: string | null })[]
  return {
    ...toSummary(row),
    customer: row.customer_phone ? { phone: row.customer_phone, name: row.customer_name ?? "" } : null,
    points: row.points_balance === null ? null : { spent: row.points_spent, earned: row.points_earned, balance: row.points_balance },
    buyer: row.buyer_gstin ? { gstin: row.buyer_gstin, name: row.buyer_name ?? "", address: row.buyer_address ?? "" } : null,
    lines: lines.map((l) => ({
      qty: l.qty,
      ...(l.discount_paise > 0 ? { off: { paise: l.discount_paise, ofQty: l.qty } } : {}),
      product: {
        id: l.product_id, barcode: l.barcode, name: l.name, nameTa: l.name_ta,
        hsn: l.hsn, gstRate: l.gst_rate, pricePaise: l.price_paise, byWeight: l.by_weight === 1, mrpPaise: l.mrp_paise, second: null,
      },
    })),
    totals: {
      itemCount: row.item_count, grossPaise: row.gross_paise, taxablePaise: row.taxable_paise, cgstPaise: row.cgst_paise,
      sgstPaise: row.sgst_paise, roundOffPaise: row.round_off_paise, payablePaise: row.payable_paise, discountPaise: row.discount_paise,
    },
    payments: payments.map((p) => ({ ...p, reference: p.reference ?? undefined })),
    refunds: refundsOf(db, id),
  }
}

interface RefundRow {
  id: string
  kind: RefundKind
  number: string | null
  created_at: string
  reason: string
  method: PaymentMethod
  item_count: number
  gross_paise: number
  taxable_paise: number
  cgst_paise: number
  sgst_paise: number
  round_off_paise: number
  refund_paise: number
  discount_paise: number
  points_back: number
  printed_at: string | null
  undo_id: string | null
  undo_at: string
  undo_reason: string
  undo_method: PaymentMethod
  undo_printed_at: string | null
  by: string | null
  approved_by_name: string | null
  undo_by: string | null
  undo_approved_by: string | null
}

/** Returns and the cancellation of a bill in the order they were saved: the clock may have been set back in between. */
function refundsOf(db: Db, saleId: string): Refund[] {
  const rows = db.prepare(
    `SELECT r.*, u.id AS undo_id, u.created_at AS undo_at, u.reason AS undo_reason, u.method AS undo_method, u.printed_at AS undo_printed_at,
       (SELECT name FROM staff WHERE id = r.staff_id) AS by, (SELECT name FROM staff WHERE id = r.approved_by) AS approved_by_name,
       (SELECT name FROM staff WHERE id = u.staff_id) AS undo_by, (SELECT name FROM staff WHERE id = u.approved_by) AS undo_approved_by
     FROM refunds r LEFT JOIN refund_undos u ON u.refund_id = r.id WHERE r.sale_id = ? ORDER BY r.rowid`,
  ).all(saleId) as RefundRow[]
  const lines = db.prepare("SELECT line_no AS lineNo, qty FROM refund_lines WHERE refund_id = ? ORDER BY line_no")
  return rows.map((r) => ({
    id: r.id, kind: r.kind, number: r.number, createdAt: r.created_at, reason: r.reason, method: r.method, printed: r.printed_at !== null,
    by: r.by, approvedBy: r.approved_by_name,
    totals: {
      itemCount: r.item_count, grossPaise: r.gross_paise, taxablePaise: r.taxable_paise, cgstPaise: r.cgst_paise,
      sgstPaise: r.sgst_paise, roundOffPaise: r.round_off_paise, payablePaise: r.refund_paise, discountPaise: r.discount_paise,
    },
    pointsBack: r.points_back,
    lines: lines.all(r.id) as RefundLine[],
    undo: r.undo_id === null
      ? null
      : { id: r.undo_id, createdAt: r.undo_at, reason: r.undo_reason, method: r.undo_method, printed: r.undo_printed_at !== null, by: r.undo_by, approvedBy: r.undo_approved_by },
  }))
}

/** Keeps the time of the first print of a bill or refund slip: every later copy is a duplicate. */
export function markPrinted(db: Db, id: string): void {
  const now = new Date().toISOString()
  for (const table of ["sales", "refunds", "refund_undos", "shifts", "cash_movements"]) db.prepare(`UPDATE ${table} SET printed_at = ? WHERE id = ? AND printed_at IS NULL`).run(now, id)
}

/** Recent bills, refunds, shift summaries and cash slips that never printed, e.g. because the POS was closed while the printer was off. */
export function unprintedBills(db: Db): string[] {
  const since = new Date(Date.now() - REMIND_DAYS * 86_400_000).toISOString()
  const rows = db
    .prepare(
      `SELECT invoice_no AS name, created_at FROM sales s WHERE printed_at IS NULL AND created_at >= ?
         AND NOT EXISTS (SELECT 1 FROM refunds WHERE sale_id = s.id AND kind = 'cancel')
       UNION ALL
       SELECT COALESCE(r.number, 'cancellation of ' || s.invoice_no), r.created_at FROM refunds r JOIN sales s ON s.id = r.sale_id
         WHERE r.printed_at IS NULL AND r.created_at >= ? AND r.id NOT IN (SELECT refund_id FROM refund_undos)
       UNION ALL
       SELECT 'cancelled credit note ' || r.number, u.created_at FROM refund_undos u JOIN refunds r ON r.id = u.refund_id
         WHERE u.printed_at IS NULL AND u.created_at >= ?
       UNION ALL
       SELECT st.name || '''s shift summary (F6)', sh.closed_at FROM shifts sh JOIN staff st ON st.id = sh.staff_id
         WHERE sh.printed_at IS NULL AND sh.closed_at >= ?
       UNION ALL
       SELECT 'cash slip for ₹' || printf('%.2f', amount_paise / 100.0) || ' (F6, then F10)', created_at FROM cash_movements
         WHERE printed_at IS NULL AND created_at >= ?
       ORDER BY created_at`,
    )
    .all(since, since, since, since, since) as { name: string }[]
  return rows.map((r) => r.name)
}
