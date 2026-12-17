import { test } from "node:test"
import assert from "node:assert/strict"
import { listCustomers, renameCustomer } from "./customers"
import { openDatabase } from "./db"
import { listProducts, seedSampleProducts } from "./products"
import { saveRefund } from "./refunds"
import { saveSale } from "./sales"

test("customers are found by any digits of the number or part of the name, with their bills and points", () => {
  const db = openDatabase(":memory:")
  seedSampleProducts(db)
  const [item] = listProducts(db)
  db.prepare("UPDATE products SET price_paise = 20000, mrp_paise = 20000 WHERE id = ?").run(item.id)
  const rules = { on: true, perHundred: 1, minSpend: 10, maxPct: 50 }
  const sell = (customer: { phone: string; name: string }) =>
    saveSale(db, { lines: [{ productId: item.id, qty: 1 }], payments: [{ method: "cash", amountPaise: 20000 }], customer }, "C1", undefined, undefined, rules)
  sell({ phone: "9876543210", name: "Lakshmi" })
  const cancelled = sell({ phone: "9876543210", name: "" })
  sell({ phone: "9123456789", name: "Ravi Kumar" })
  saveRefund(db, { saleId: cancelled.id, kind: "cancel", lines: [], method: "cash", reason: "Other reason" }, "C1")
  const [lakshmi] = listCustomers(db, "3210")
  assert.deepEqual([lakshmi.name, lakshmi.bills, lakshmi.spentPaise, lakshmi.points], ["Lakshmi", 1, 20000, 2], "the cancelled bill doesn't count")
  assert.deepEqual(listCustomers(db, "+91 98765 43210").map((c) => c.phone), ["9876543210"])
  assert.deepEqual(listCustomers(db, "kumar").map((c) => c.name), ["Ravi Kumar"])
  assert.equal(listCustomers(db, "").length, 2)
  assert.deepEqual(listCustomers(db, "%"), [])
  renameCustomer(db, "9123456789", " Ravi K ")
  assert.equal(listCustomers(db, "ravi")[0].name, "Ravi K")
  assert.throws(() => renameCustomer(db, "9000000000", "X"), /No such customer/)
})
