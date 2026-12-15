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

test("a bill keeps the name, HSN, GST rate and price it was sold with", () => {
  const sale = saveSale(db, { lines, payments: [{ method: "cash", amountPaise: bill }] }, "C1")
  const event = db.prepare("SELECT payload FROM outbox ORDER BY id DESC LIMIT 1").get() as { payload: string }
  db.prepare("UPDATE products SET name = 'Renamed', gst_rate = 28, hsn = '9999' WHERE id = ?").run(product.id)
  const row = db.prepare("SELECT name, hsn, gst_rate, price_paise FROM sale_lines WHERE sale_id = ?").get(sale.id)
  assert.deepEqual(row, { name: product.name, hsn: product.hsn, gst_rate: product.gstRate, price_paise: product.pricePaise })
  const [line] = JSON.parse(event.payload).lines
  assert.equal(line.pricePaise, product.pricePaise)
  assert.equal(line.amountPaise, bill)
})

test("a counter without a code can't bill, and a free bill needs no payment", () => {
  assert.throws(() => saveSale(db, { lines, payments: [{ method: "cash", amountPaise: bill }] }, ""), /no code yet/)
  db.prepare("UPDATE products SET price_paise = 0 WHERE id = ?").run(product.id)
  assert.equal(saveSale(db, { lines, payments: [] }, "C1").totals.payablePaise, 0)
})
