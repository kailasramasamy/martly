import { test } from "node:test"
import assert from "node:assert/strict"
import type { CatalogueItem } from "../shared/items"
import { loadCatalogue } from "./catalogue"
import { openDatabase } from "./db"
import { checkItems } from "./itemChecks"
import { saveCurrentBill } from "./openBills"
import { counterPrices, setPrice } from "./prices"
import { findByBarcode, setKgPrice, setSecondPrice } from "./products"
import { addStaff } from "./staff"

const item = (id: string, pricePaise: number, mrpPaise: number | null): CatalogueItem => ({
  id, barcode: `890${id}`, name: `Biscuit ${id}`, nameTa: null, hsn: "1905", gstRate: 18, pricePaise, mrpPaise, imageUrl: null, category: null, subcategory: null, brand: null, food: null, stocked: true,
})

function setup() {
  const db = openDatabase(":memory:")
  loadCatalogue(db, [item("1", 3000, 2700), item("2", 1000, null)])
  const meena = addStaff(db, { name: "Meena", role: "manager", pin: "1111" })
  return { db, by: meena.id }
}

test("a manager fixes a price above its MRP, and the change is kept with who made it", () => {
  const { db, by } = setup()
  const fixed = setPrice(db, "1", { pricePaise: 2700, mrpPaise: 2700 }, by, new Date("2026-12-17T10:00:00Z"))
  assert.deepEqual([fixed.pricePaise, fixed.mrpPaise], [2700, 2700])
  assert.deepEqual(db.prepare("SELECT staff_id, old_price_paise, new_price_paise, old_mrp_paise, new_mrp_paise, changed_at FROM price_changes").all(),
    [{ staff_id: by, old_price_paise: 3000, new_price_paise: 2700, old_mrp_paise: 2700, new_mrp_paise: 2700, changed_at: "2026-12-17T10:00:00.000Z" }])
  assert.equal(setPrice(db, "2", { pricePaise: 1200, mrpPaise: null }, by).mrpPaise, null)
  assert.deepEqual(counterPrices(db).map((p) => p.id), ["1", "2"])
  const changed = checkItems(db, "changed")
  assert.deepEqual(changed.items.map((i) => [i.id, i.change?.was, i.change?.staffName]), [["2", "₹10.00", "Meena"], ["1", "₹30.00", "Meena"]])
})

test("a price is refused above the MRP, on the bill, for weighed items and for unknown ones", () => {
  const { db, by } = setup()
  assert.throws(() => setPrice(db, "1", { pricePaise: 2800, mrpPaise: 2700 }, by), /above the MRP/)
  assert.throws(() => setPrice(db, "1", { pricePaise: 0, mrpPaise: null }, by), /Type the price/)
  assert.throws(() => setPrice(db, "nope", { pricePaise: 100, mrpPaise: null }, by), /not found/)
  saveCurrentBill(db, { lines: [{ productId: "2", name: "Biscuit 2", qty: 1, pricePaise: 1000, byWeight: false }], missed: [] })
  assert.throws(() => setPrice(db, "2", { pricePaise: 900, mrpPaise: null }, by), /on the bill/)
  setKgPrice(db, "1", 4000)
  assert.throws(() => setPrice(db, "1", { pricePaise: 3000, mrpPaise: null }, by), /price per kg/)
  setKgPrice(db, "1", null)
  setPrice(db, "1", { pricePaise: 2500, mrpPaise: 2700 }, by)
  setSecondPrice(db, "1", { mrpPaise: 3000, pricePaise: 2900 })
  assert.throws(() => setPrice(db, "1", { pricePaise: 2500, mrpPaise: 3000 }, by), /other packs/)
  assert.equal(db.prepare("SELECT COUNT(*) FROM price_changes").pluck().get(), 1)
})

test("the next list from Martly puts Martly's price back", () => {
  const { db, by } = setup()
  setPrice(db, "1", { pricePaise: 2700, mrpPaise: 2700 }, by)
  loadCatalogue(db, [item("1", 2600, 2800)])
  assert.deepEqual([findByBarcode(db, "8901")?.pricePaise, findByBarcode(db, "8901")?.mrpPaise], [2600, 2800])
  assert.deepEqual(counterPrices(db), [])
})
