import { test } from "node:test"
import assert from "node:assert/strict"
import type { CatalogueItem } from "../shared/items"
import { counterBarcodes, setBarcode } from "./barcodes"
import { loadCatalogue } from "./catalogue"
import { openDatabase } from "./db"
import { checkItems } from "./itemChecks"
import { saveCurrentBill } from "./openBills"
import { findByBarcode } from "./products"
import { addStaff } from "./staff"

const item = (id: string, barcode: string | null): CatalogueItem => ({
  id, barcode, name: `Soap ${id}`, nameTa: null, hsn: "3401", gstRate: 18, pricePaise: 4000, mrpPaise: 4000, imageUrl: null, category: null, subcategory: null, brand: null, food: null, stocked: true,
})

function setup() {
  const db = openDatabase(":memory:")
  loadCatalogue(db, [item("a", null), item("b", "8901000000002"), item("c", null)])
  return { db, by: addStaff(db, { name: "Meena", role: "manager", pin: "1111" }).id }
}

test("a manager scans a pack to give its item a barcode; the change is kept with who made it", () => {
  const { db, by } = setup()
  setBarcode(db, "a", " 8901000000001 ", by, new Date("2026-12-17T10:00:00Z"))
  assert.equal(findByBarcode(db, "8901000000001")?.id, "a")
  assert.deepEqual(db.prepare("SELECT staff_id, old_barcode, new_barcode FROM barcode_changes").all(), [{ staff_id: by, old_barcode: null, new_barcode: "8901000000001" }])
  setBarcode(db, "b", "8901000000009", by)
  assert.equal(findByBarcode(db, "8901000000002"), null)
  const coded = checkItems(db, "coded")
  assert.deepEqual(coded.items.map((i) => [i.id, i.change?.was, i.change?.staffName]), [["b", "8901000000002", "Meena"], ["a", null, "Meena"]])
  assert.deepEqual(checkItems(db, "barcode").items.map((i) => i.id), ["c"])
})

test("a barcode is refused when another item has it, it's the same, it's not a barcode, or the item is on the bill", () => {
  const { db, by } = setup()
  assert.throws(() => setBarcode(db, "a", "8901000000002", by), /That barcode is on Soap b/)
  assert.throws(() => setBarcode(db, "b", "8901000000002", by), /already its barcode/)
  assert.throws(() => setBarcode(db, "a", "12", by), /4 to 30 characters/)
  assert.throws(() => setBarcode(db, "a", "8901 0000", by), /no spaces/)
  assert.throws(() => setBarcode(db, "nope", "8901000000003", by), /Item not found/)
  saveCurrentBill(db, { lines: [{ productId: "a", name: "Soap a", qty: 1, pricePaise: 4000, byWeight: false }], missed: [] })
  assert.throws(() => setBarcode(db, "a", "8901000000003", by), /on the bill/)
})

test("the next item list from Martly keeps a counter barcode while Martly has none, and uses Martly's once it has one", () => {
  const { db, by } = setup()
  setBarcode(db, "a", "8901000000001", by)
  setBarcode(db, "c", "8901000000003", by)
  loadCatalogue(db, [item("a", null), item("b", "8901000000002"), item("c", "8901000000033")])
  assert.equal(findByBarcode(db, "8901000000001")?.id, "a")
  assert.equal(findByBarcode(db, "8901000000033")?.id, "c")
  assert.deepEqual(counterBarcodes(db).map((p) => p.id), ["a"])
  // Martly gives the counter's barcode to another item: that one has it now
  loadCatalogue(db, [item("a", null), item("b", "8901000000001"), item("c", "8901000000033")])
  assert.equal(findByBarcode(db, "8901000000001")?.id, "b")
  assert.deepEqual(counterBarcodes(db), [])
})
