import { test } from "node:test"
import assert from "node:assert/strict"
import { getBill, listBills, markPrinted, unprintedBills } from "./bills"
import { openDatabase } from "./db"
import { listProducts, seedSampleProducts } from "./products"
import { saveSale } from "./sales"

const db = openDatabase(":memory:")
seedSampleProducts(db)
const [a, b] = listProducts(db)
db.prepare("UPDATE products SET price_paise = 5000 WHERE id = ?").run(a.id)
db.prepare("UPDATE products SET price_paise = 1200 WHERE id = ?").run(b.id)
const sell = (productId: string, qty: number, payments: Parameters<typeof saveSale>[1]["payments"]) =>
  saveSale(db, { lines: [{ productId, qty }], payments }, "C1")
const first = sell(a.id, 2, [{ method: "cash", amountPaise: 4000 }, { method: "upi", amountPaise: 6000, reference: "4821" }])
const second = sell(b.id, 1, [{ method: "card", amountPaise: 1200 }])
for (let i = 0; i < 10; i++) sell(a.id, 1, [{ method: "cash", amountPaise: 10000 }])
const numbers = (search: string) => listBills(db, search).map((s) => Number(s.invoiceNo.slice(-6)))

test("lists newest first and finds by number, amount or date", () => {
  assert.deepEqual(numbers(""), [12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1])
  assert.deepEqual(numbers("12"), [12, 2], "bill 12 first, then the bill of ₹12")
  assert.deepEqual(numbers("1"), [1, 11], "the exact number before ones that only end in it")
  assert.deepEqual(numbers("₹100"), [1])
  assert.deepEqual(numbers("c1/2627/000003").length, numbers("C1/2627/000003").length)
  assert.deepEqual(numbers("%"), [], "wildcards are plain text")
  const now = new Date()
  assert.equal(numbers(`${now.getDate()}/${now.getMonth() + 1}`).length, 12)
  assert.deepEqual(numbers("1/1/2020"), [])
})

test("a saved bill comes back as sold, even after the product changes", () => {
  db.prepare("UPDATE products SET name = 'Renamed', price_paise = 99900, gst_rate = 28 WHERE id = ?").run(a.id)
  const bill = getBill(db, first.id)
  assert.ok(bill)
  assert.deepEqual(bill.lines, [{ qty: 2, product: { ...a, pricePaise: 5000 } }])
  assert.deepEqual(bill.totals, first.totals)
  assert.deepEqual(bill.payments, [{ method: "cash", amountPaise: 4000, reference: undefined }, { method: "upi", amountPaise: 6000, reference: "4821" }])
  assert.deepEqual(bill.methods, ["cash", "upi"])
  assert.equal(getBill(db, "nope"), null)
})

test("a bill is unprinted until its first print, which is remembered", () => {
  assert.equal(unprintedBills(db).length, 12)
  markPrinted(db, second.id)
  assert.equal(getBill(db, second.id)?.printed, true)
  assert.equal(getBill(db, first.id)?.printed, false)
  assert.ok(!unprintedBills(db).includes(second.invoiceNo))
  db.prepare("UPDATE sales SET created_at = '2020-01-01T00:00:00.000Z' WHERE id = ?").run(first.id)
  assert.ok(!unprintedBills(db).includes(first.invoiceNo), "old ones aren't brought up at every start")
})

test("a busy day is listed in full; other lists stop at the latest 200", () => {
  const columns = "gross_paise, taxable_paise, cgst_paise, sgst_paise, round_off_paise, payable_paise, tendered_paise, printed_at, staff_id, shift_id"
  const insert = db.prepare(`INSERT INTO sales (id, invoice_no, created_at, ${columns}) SELECT ?, ?, '2026-01-05T06:00:00.000Z', ${columns} FROM sales WHERE id = ?`)
  for (let i = 1; i <= 320; i++) insert.run(`busy-${i}`, `C1/2526/${String(i).padStart(6, "0")}`, second.id)
  assert.equal(listBills(db, "5/1/2026").length, 320)
  assert.equal(listBills(db, "").length, 200)
})
