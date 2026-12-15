import { test } from "node:test"
import assert from "node:assert/strict"
import { openDatabase } from "./db"
import { listProducts, seedSampleProducts } from "./products"
import { InvalidSaleError, saveSale } from "./sales"

const db = openDatabase(":memory:")
seedSampleProducts(db)
const product = listProducts(db)[0]
const lines = [{ productId: product.id, qty: 2 }]
const bill = 2 * product.pricePaise

test("a split bill stores each part and the total handed over", () => {
  const cashPart = Math.floor(bill / 2)
  const sale = saveSale(db, { lines, payments: [
    { method: "cash", amountPaise: cashPart },
    { method: "upi", amountPaise: bill - cashPart, reference: " 4821 " },
  ] }, "C1")
  const parts = db.prepare("SELECT method, amount_paise, reference FROM sale_payments WHERE sale_id = ? ORDER BY part_no").all(sale.id)
  assert.deepEqual(parts, [
    { method: "cash", amount_paise: cashPart, reference: null },
    { method: "upi", amount_paise: bill - cashPart, reference: "4821" },
  ])
  const row = db.prepare("SELECT tendered_paise FROM sales WHERE id = ?").get(sale.id) as { tendered_paise: number }
  assert.equal(row.tendered_paise, bill)
  const event = db.prepare("SELECT payload FROM outbox ORDER BY id DESC LIMIT 1").get() as { payload: string }
  assert.equal(JSON.parse(event.payload).payments.length, 2, "payments go to Martly with the sale")
})

test("a bill that isn't fully paid, or a UPI overpayment, is refused and uses no bill number", () => {
  const before = db.prepare("SELECT COUNT(*) AS n FROM sales").get() as { n: number }
  assert.throws(() => saveSale(db, { lines, payments: [{ method: "cash", amountPaise: bill - 1 }] }, "C1"), InvalidSaleError)
  assert.throws(() => saveSale(db, { lines, payments: [{ method: "upi", amountPaise: bill + 100 }] }, "C1"), InvalidSaleError)
  assert.throws(() => saveSale(db, { lines, payments: [] }, "C1"), InvalidSaleError)
  const after = db.prepare("SELECT COUNT(*) AS n FROM sales").get() as { n: number }
  assert.equal(after.n, before.n)
  const next = saveSale(db, { lines, payments: [{ method: "card", amountPaise: bill }] }, "C1")
  assert.match(next.invoiceNo, /\/000002$/)
})
