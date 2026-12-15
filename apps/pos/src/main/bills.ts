import { MAX_BILLS, parseBillQuery, type BillQuery } from "../shared/billSearch"
import type { Payment, PaymentMethod } from "../shared/payments"
import type { BillSummary, SavedBill } from "../shared/types"
import type { Db } from "./db"

/** Older unprinted bills are still in the list, but no longer brought up when the POS starts */
const REMIND_DAYS = 2

interface SaleRow {
  id: string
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
}

const SELECT_SALES = `SELECT s.*,
  (SELECT COALESCE(SUM(qty), 0) FROM sale_lines WHERE sale_id = s.id) AS item_count,
  (SELECT group_concat(method) FROM (SELECT DISTINCT method FROM sale_payments WHERE sale_id = s.id ORDER BY part_no)) AS methods
  FROM sales s`

const toSummary = (r: SaleRow): BillSummary => ({
  id: r.id,
  invoiceNo: r.invoice_no,
  createdAt: r.created_at,
  payablePaise: r.payable_paise,
  itemCount: r.item_count,
  methods: (r.methods?.split(",") ?? []) as PaymentMethod[],
  printed: r.printed_at !== null,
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
    case "digits":
      return { sql: "(s.invoice_no LIKE ? OR s.payable_paise = ?)", params: [`%${query.digits}`, query.paise] }
    case "billNo":
      return { sql: "s.invoice_no LIKE ? ESCAPE '\\'", params: [`%${escapeLike(query.text)}%`] }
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
    lines: lines.map((l) => ({
      qty: l.qty,
      product: {
        id: l.product_id, barcode: l.barcode, name: l.name, nameTa: l.name_ta,
        hsn: l.hsn, gstRate: l.gst_rate, pricePaise: l.price_paise,
      },
    })),
    totals: {
      itemCount: row.item_count, grossPaise: row.gross_paise, taxablePaise: row.taxable_paise, cgstPaise: row.cgst_paise,
      sgstPaise: row.sgst_paise, roundOffPaise: row.round_off_paise, payablePaise: row.payable_paise,
    },
    payments: payments.map((p) => ({ ...p, reference: p.reference ?? undefined })),
  }
}

/** Keeps the time of the first print: every later copy is a duplicate. */
export function markPrinted(db: Db, id: string): void {
  db.prepare("UPDATE sales SET printed_at = ? WHERE id = ? AND printed_at IS NULL").run(new Date().toISOString(), id)
}

/** Numbers of recent bills that never printed, e.g. because the POS was closed while the printer was off. */
export function unprintedBills(db: Db): string[] {
  const since = new Date(Date.now() - REMIND_DAYS * 86_400_000).toISOString()
  const rows = db
    .prepare("SELECT invoice_no FROM sales WHERE printed_at IS NULL AND created_at >= ? ORDER BY created_at")
    .all(since) as { invoice_no: string }[]
  return rows.map((r) => r.invoice_no)
}
