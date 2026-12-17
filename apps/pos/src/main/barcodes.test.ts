import { test } from "node:test"
import assert from "node:assert/strict"
import type { CatalogueItem } from "../shared/items"
import { addBarcode, counterBarcodes, itemBarcodes, removeBarcode } from "./barcodes"
import { loadCatalogue } from "./catalogue"
import { openDatabase } from "./db"
import { checkItems } from "./itemChecks"
import { exploreItems } from "./items"
import { saveCurrentBill } from "./openBills"
import { findByBarcode } from "./products"
import { searchProducts } from "./search"
import { addStaff } from "./staff"
import { NO_FILTERS } from "../shared/items"

const item = (id: string, barcode: string | null): CatalogueItem => ({
  id, barcode, name: `Soap ${id}`, nameTa: null, hsn: "3401", gstRate: 18, pricePaise: 4000, mrpPaise: 4000, imageUrl: null, category: null, subcategory: null, brand: null, food: null, stocked: true,
})
const LIST = [item("a", null), item("b", "8901000000002"), item("c", null)]

function setup() {
  const db = openDatabase(":memory:")
  loadCatalogue(db, LIST)
  return { db, by: addStaff(db, { name: "Meena", role: "manager", pin: "1111" }).id }
}
const codes = (db: ReturnType<typeof openDatabase>, id: string) => itemBarcodes(db, id).map((b) => `${b.barcode}${b.main ? " main" : ""}${b.fromMartly ? " martly" : ""}`)

test("a manager scans packs onto an item: the first barcode is the main one, the next ones are extra, and all of them scan", () => {
  const { db, by } = setup()
  addBarcode(db, "a", " 8901000000001 ", by, new Date("2026-12-17T10:00:00Z"))
  const withTwo = addBarcode(db, "a", "8901000000011", by)
  assert.deepEqual(withTwo.extraBarcodes, ["8901000000011"])
  addBarcode(db, "b", "8901000000022", by)
  assert.deepEqual(codes(db, "a"), ["8901000000001 main", "8901000000011"])
  assert.deepEqual(codes(db, "b"), ["8901000000002 main martly", "8901000000022"])
  for (const [code, id] of [["8901000000001", "a"], ["8901000000011", "a"], ["8901000000022", "b"]]) assert.equal(findByBarcode(db, code)?.id, id)
  assert.equal(exploreItems(db, { ...NO_FILTERS, text: "8901000000022", scanned: true }).items[0]?.id, "b")
  assert.deepEqual(checkItems(db, "coded").items.map((i) => [i.id, i.barcode, i.extraBarcodes]), [["b", "8901000000002", ["8901000000022"]], ["a", "8901000000001", ["8901000000011"]]])
  assert.deepEqual(checkItems(db, "barcode").items.map((i) => i.id), ["c"])
})

test("a barcode is refused when it's on any item, it's not a barcode, or the item is on the bill; Martly's stays", () => {
  const { db, by } = setup()
  addBarcode(db, "a", "8901000000001", by)
  addBarcode(db, "a", "8901000000011", by)
  assert.throws(() => addBarcode(db, "c", "8901000000002", by), /That barcode is on Soap b/)
  assert.throws(() => addBarcode(db, "c", "8901000000011", by), /That barcode is on Soap a/, "an extra one too")
  assert.throws(() => addBarcode(db, "a", "8901000000011", by), /has this barcode already/)
  assert.throws(() => addBarcode(db, "c", "12", by), /4 to 30 characters/)
  assert.throws(() => addBarcode(db, "nope", "8901000000003", by), /Item not found/)
  assert.throws(() => removeBarcode(db, "b", "8901000000002", by), /comes from Martly/)
  saveCurrentBill(db, { lines: [{ productId: "c", name: "Soap c", qty: 1, pricePaise: 4000, byWeight: false }], missed: [] })
  assert.throws(() => addBarcode(db, "c", "8901000000003", by), /on the bill/)
})

test("removing the main barcode hands over to the next; every change is kept", () => {
  const { db, by } = setup()
  addBarcode(db, "a", "8901000000001", by)
  addBarcode(db, "a", "8901000000011", by)
  removeBarcode(db, "a", "8901000000001", by)
  assert.deepEqual(codes(db, "a"), ["8901000000011 main"])
  assert.equal(findByBarcode(db, "8901000000001"), null)
  removeBarcode(db, "a", "8901000000011", by)
  assert.deepEqual(codes(db, "a"), [])
  assert.deepEqual(checkItems(db, "barcode").items.map((i) => i.id), ["a", "c"])
  assert.deepEqual(db.prepare("SELECT action, old_barcode, new_barcode FROM barcode_changes ORDER BY id").all().map((r) => Object.values(r as object).join(" ")),
    ["add  8901000000001", "add  8901000000011", "remove 8901000000001 8901000000001", "remove 8901000000011 8901000000011"])
})

test("Martly's next list keeps counter barcodes: as extras when Martly has its own, and gone only when Martly gives one to another item", () => {
  const { db, by } = setup()
  addBarcode(db, "a", "8901000000001", by)
  addBarcode(db, "c", "8901000000003", by)
  addBarcode(db, "b", "8901000000022", by)
  loadCatalogue(db, [item("a", null), item("b", "8901000000002"), item("c", "8901000000033")])
  assert.deepEqual(codes(db, "a"), ["8901000000001 main"])
  assert.deepEqual(codes(db, "c"), ["8901000000033 main martly", "8901000000003"])
  assert.deepEqual(codes(db, "b"), ["8901000000002 main martly", "8901000000022"])
  loadCatalogue(db, [item("a", "8901000000022"), item("b", "8901000000001"), item("c", "8901000000033")])
  assert.deepEqual(codes(db, "a"), ["8901000000022 main martly"])
  assert.deepEqual(codes(db, "b"), ["8901000000001 main martly"])
  assert.deepEqual(counterBarcodes(db).map((p) => `${p.id} ${p.barcode}`), ["c 8901000000003"])
})

test("an item whose main barcode Martly gives to another item keeps its extra one as the main", () => {
  const { db, by } = setup()
  addBarcode(db, "a", "8901000000001", by)
  addBarcode(db, "a", "8901000000011", by)
  loadCatalogue(db, [item("a", null), item("b", "8901000000001"), item("c", null)])
  assert.deepEqual(codes(db, "a"), ["8901000000011 main"])
  assert.deepEqual(checkItems(db, "barcode").items.map((i) => i.id), ["c"])
})

test("the end of an extra barcode finds its item, in the search and in Items", () => {
  const { db, by } = setup()
  addBarcode(db, "b", "8901000004321", by)
  assert.deepEqual(searchProducts(db, "4321").map((p) => p.id), ["b"])
  assert.deepEqual(exploreItems(db, { ...NO_FILTERS, text: "4321", scanned: false }).items.map((i) => i.id), ["b"])
})
