import { test } from "node:test"
import assert from "node:assert/strict"
import { openDatabase } from "./db"
import { holdBill, listHeldBills, loadCurrentBill, resumeHeldBill, saveCurrentBill } from "./openBills"
import { listProducts, seedSampleProducts } from "./products"
import { saveSale } from "./sales"

function setup() {
  const db = openDatabase(":memory:")
  seedSampleProducts(db)
  const [a, b] = listProducts(db)
  const line = (p: typeof a, qty: number) => ({ productId: p.id, name: p.name, qty, pricePaise: p.pricePaise })
  return { db, a, b, line }
}

test("the bill on screen survives a restart, and an emptied one doesn't come back", () => {
  const { db, a, b, line } = setup()
  assert.equal(loadCurrentBill(db), null)
  saveCurrentBill(db, [line(a, 2)])
  saveCurrentBill(db, [line(a, 2), line(b, 1)])
  assert.deepEqual(loadCurrentBill(db), { note: null, lines: [{ product: a, qty: 2 }, { product: b, qty: 1 }], changes: [], itemCount: 3 })
  saveCurrentBill(db, [])
  assert.equal(loadCurrentBill(db), null)
})

test("a paid bill never comes back as unfinished; a refused payment leaves it", () => {
  const { db, a, line } = setup()
  db.prepare("UPDATE products SET price_paise = 5000 WHERE id = ?").run(a.id)
  saveCurrentBill(db, [line({ ...a, pricePaise: 5000 }, 1)])
  const lines = [{ productId: a.id, qty: 1 }]
  assert.throws(() => saveSale(db, { lines, payments: [] }, "C1"))
  assert.ok(loadCurrentBill(db))
  saveSale(db, { lines, payments: [{ method: "cash", amountPaise: 5000 }] }, "C1")
  assert.equal(loadCurrentBill(db), null)
})

test("holding moves the bill aside; resuming brings it back once", () => {
  const { db, a, b, line } = setup()
  saveCurrentBill(db, [line(a, 2)])
  holdBill(db, [line(a, 2)], "  blue shirt ")
  assert.equal(loadCurrentBill(db), null)
  holdBill(db, [line(b, 1)], "")
  const held = listHeldBills(db)
  assert.deepEqual(held.map((h) => [h.note, h.itemCount, h.lines]), [["blue shirt", 2, [line(a, 2)]], [null, 1, [line(b, 1)]]])
  saveCurrentBill(db, [line(b, 5)])
  assert.deepEqual(resumeHeldBill(db, held[0].id, [line(b, 5)])?.lines, [{ product: a, qty: 2 }])
  assert.deepEqual(listHeldBills(db).map((h) => h.itemCount), [1, 5], "the bill on screen takes its place on hold")
  assert.equal(loadCurrentBill(db)?.itemCount, 2, "safe from a power cut straight away")
  saveCurrentBill(db, [])
  assert.equal(resumeHeldBill(db, held[0].id, [line(b, 3)]), null)
  assert.equal(listHeldBills(db).length, 2, "nothing is held when there's nothing to bring back")
  assert.throws(() => holdBill(db, [], ""), /nothing to hold/)
})

test("a held bill keeps its note when it comes back and is swapped out again", () => {
  const { db, a, b, line } = setup()
  holdBill(db, [line(a, 1)], "blue shirt")
  holdBill(db, [line(b, 1)], "")
  const [blue, other] = listHeldBills(db)
  assert.equal(resumeHeldBill(db, blue.id, [])?.note, "blue shirt")
  saveCurrentBill(db, [line(a, 3)])
  assert.equal(loadCurrentBill(db)?.note, "blue shirt", "still there after more scans and a power cut")
  resumeHeldBill(db, other.id, [line(a, 3)])
  assert.deepEqual(listHeldBills(db).map((h) => [h.note, h.itemCount]), [["blue shirt", 3]])
  saveCurrentBill(db, [])
  saveCurrentBill(db, [line(b, 1)])
  assert.equal(loadCurrentBill(db)?.note, null, "the next customer doesn't get it")
})

test("price changes and removed products are reported when a bill comes back", () => {
  const { db, a, b, line } = setup()
  saveCurrentBill(db, [line(a, 1), line(b, 1)])
  db.prepare("UPDATE products SET price_paise = ? WHERE id = ?").run(a.pricePaise + 200, a.id)
  db.prepare("DELETE FROM products WHERE id = ?").run(b.id)
  const bill = loadCurrentBill(db)
  assert.equal(bill?.lines.length, 1)
  assert.equal(bill?.lines[0].product.pricePaise, a.pricePaise + 200)
  assert.equal(bill?.changes.length, 2)
  assert.match(bill?.changes[0] ?? "", /is now ₹/)
  assert.match(bill?.changes[1] ?? "", /no longer sold/)
})
