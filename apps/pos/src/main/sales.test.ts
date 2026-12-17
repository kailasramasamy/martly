import { test } from "node:test"
import assert from "node:assert/strict"
import { openDatabase } from "./db"
import { listProducts, seedSampleProducts } from "./products"
import { customersEnding, findBuyer, findCustomer, InvalidSaleError, saveSale } from "./sales"
import { getBill, listBills } from "./bills"
import { salesReport } from "./salesReport"
import { addStaff } from "./staff"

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

test("a discount over the limit needs the rule's approval, and the approver is kept with the bill", () => {
  // its own counter: an earlier test sets the price to 0
  const db = openDatabase(":memory:")
  seedSampleProducts(db)
  const meena = addStaff(db, { name: "Meena", role: "manager", pin: "1111" })
  const pay = (pct: number) => [{ method: "cash" as const, amountPaise: Math.round((bill - Math.round((bill * pct) / 100)) / 100) * 100 }]
  const input = { lines, billDiscount: { pct: 10 }, payments: pay(10) }
  const refuse = () => { throw new InvalidSaleError("Wrong PIN") }
  assert.throws(() => saveSale(db, input, "C1", undefined, { limitPct: 5, approve: refuse }), /Wrong PIN/)
  const within = saveSale(db, { ...input, billDiscount: { pct: 5 }, payments: pay(5) }, "C1", undefined, { limitPct: 5, approve: refuse })
  assert.equal(within.totals.discountPaise, Math.round(bill / 20))
  let pin = ""
  const over = saveSale(db, { ...input, pin: "1111" }, "C1", undefined, { limitPct: 5, approve: (p) => ((pin = p), meena.id) })
  assert.equal(pin, "1111")
  const row = db.prepare("SELECT discount_paise, discount_approved_by FROM sales WHERE id = ?").get(over.id)
  assert.deepEqual(row, { discount_paise: Math.round(bill / 10), discount_approved_by: meena.id })
  assert.throws(() => saveSale(db, { ...input, billDiscount: { pct: 150 } }, "C1"), /Bad discount on the bill/)
})

test("a business bill keeps its buyer as given, and remembers them by GSTIN for the next bill", () => {
  const db = openDatabase(":memory:")
  seedSampleProducts(db)
  const item = listProducts(db)[0]
  const pay = [{ method: "cash" as const, amountPaise: Math.round(item.pricePaise / 100) * 100 + 100 }]
  const sale = saveSale(db, { lines: [{ productId: item.id, qty: 1 }], payments: pay, buyer: { gstin: " 27aapfu0939f1zv", name: " Sri Murugan Traders ", address: "Pune" } }, "C1")
  assert.deepEqual(getBill(db, sale.id)!.buyer, { gstin: "27AAPFU0939F1ZV", name: "Sri Murugan Traders", address: "Pune" })
  assert.equal(findBuyer(db, "27AAPFU0939F1ZV")?.name, "Sri Murugan Traders")
  saveSale(db, { lines: [{ productId: item.id, qty: 1 }], payments: pay, buyer: { gstin: "27AAPFU0939F1ZV", name: "Murugan Traders Pvt Ltd", address: "Pune" } }, "C1")
  assert.equal(findBuyer(db, "27AAPFU0939F1ZV")?.name, "Murugan Traders Pvt Ltd", "a new name replaces the old")
  assert.equal(getBill(db, sale.id)!.buyer?.name, "Sri Murugan Traders", "an old bill keeps what it was printed with")
  assert.throws(() => saveSale(db, { lines: [{ productId: item.id, qty: 1 }], payments: pay, buyer: { gstin: "27AAPFU0939F1ZX", name: "X", address: "" } }, "C1"), /is wrong/)
  assert.equal(getBill(db, saveSale(db, { lines: [{ productId: item.id, qty: 1 }], payments: pay }, "C1").id)!.buyer, null)
})

test("a customer's phone goes on the bill, finds their bills, and a name given once fills in next time", () => {
  const db = openDatabase(":memory:")
  seedSampleProducts(db)
  const item = listProducts(db)[0]
  const pay = [{ method: "cash" as const, amountPaise: Math.round(item.pricePaise / 100) * 100 + 100 }]
  const sell = (customer?: { phone: string; name: string }) => saveSale(db, { lines: [{ productId: item.id, qty: 1 }], payments: pay, ...(customer ? { customer } : {}) }, "C1")
  const first = sell({ phone: "+91 98765-43210", name: " Lakshmi " })
  assert.deepEqual(getBill(db, first.id)!.customer, { phone: "9876543210", name: "Lakshmi" })
  sell({ phone: "9876543210", name: "" })
  assert.equal(findCustomer(db, "98765 43210")?.name, "Lakshmi", "no name given keeps the one before")
  const other = sell({ phone: "9876543210", name: "Someone else" })
  assert.equal(getBill(db, other.id)!.customer?.name, "Lakshmi", "only a manager renames a known customer")
  assert.equal(findCustomer(db, "9876543210")?.name, "Lakshmi")
  sell()
  assert.equal(listBills(db, "98765 43210").length, 3)
  assert.throws(() => sell({ phone: "12345", name: "" }), /10 digits/)
  const event = db.prepare("SELECT payload FROM outbox WHERE kind = 'sale.created' ORDER BY id LIMIT 1").pluck().get() as string
  assert.equal(JSON.parse(event).customer.phone, "9876543210", "Martly gets the number to match the customer")
})

test("the last 4 digits find the customers whose number ends in them, the latest billed first", () => {
  const db = openDatabase(":memory:")
  seedSampleProducts(db)
  const item = listProducts(db)[0]
  const pay = [{ method: "cash" as const, amountPaise: Math.round(item.pricePaise / 100) * 100 + 100 }]
  for (const customer of [{ phone: "9876543210", name: "Lakshmi" }, { phone: "9123403210", name: "Ravi" }, { phone: "9000011111", name: "Other" }]) {
    saveSale(db, { lines: [{ productId: item.id, qty: 1 }], payments: pay, customer }, "C1")
  }
  assert.deepEqual(customersEnding(db, "3210").map((c) => c.name).sort(), ["Lakshmi", "Ravi"])
  assert.deepEqual(customersEnding(db, "321"), [], "only 4 digits")
  assert.deepEqual(customersEnding(db, "%%%%"), [])
  saveSale(db, { lines: [{ productId: item.id, qty: 1 }], payments: pay }, "C1")
  const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
  const day = salesReport(db, { from: ymd(new Date(Date.now() - 2 * 86_400_000)), to: ymd(new Date(Date.now() + 86_400_000)) })
  assert.deepEqual([day.billCount, day.phoneBills, day.people[0].phoneBills], [4, 3, 3], "the owner sees whether cashiers ask")
})
