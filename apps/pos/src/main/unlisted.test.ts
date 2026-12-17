import { test } from "node:test"
import assert from "node:assert/strict"
import { NO_FILTERS } from "../shared/items"
import { getBill } from "./bills"
import { loadCatalogue } from "./catalogue"
import { openDatabase } from "./db"
import { exploreItems } from "./items"
import { findByBarcode, listProducts, seedSampleProducts } from "./products"
import { saveRefund } from "./refunds"
import { saveSale } from "./sales"
import { salesReport } from "./salesReport"
import { searchProducts } from "./search"
import { openShift, startShift } from "./shifts"
import { addStaff } from "./staff"
import { addUnlisted, listUnlisted } from "./unlisted"

const CODE = "8900000000017"

function setup() {
  const db = openDatabase(":memory:")
  seedSampleProducts(db)
  const meena = addStaff(db, { name: "Meena", role: "manager", pin: "1111" })
  startShift(db, meena.id, 0)
  const by = { staffId: meena.id, shiftId: openShift(db)?.id ?? "" }
  const enter = (pricePaise: number, name = "") => addUnlisted(db, { barcode: CODE, name, pricePaise, gstRate: 18 }, meena.id, null)
  const sell = (productId: string, qty: number, amountPaise: number) => saveSale(db, { lines: [{ productId, qty }], payments: [{ method: "cash", amountPaise }] }, "C1", by).id
  const giveBack = (saleId: string) => saveRefund(db, { saleId, kind: "return", lines: [{ lineNo: 1, qty: 1 }], method: "cash", reason: "Wrong item" }, "C1", new Date(), new Date(), { ...by, approvedBy: meena.id })
  return { db, meena, enter, sell, giveBack }
}

test("it is billed with its barcode, typed price and GST, and can be returned", () => {
  const { db, enter, sell, giveBack } = setup()
  const toy = enter(11800)
  assert.deepEqual([toy.name, toy.barcode, toy.gstRate], ["Other item", CODE, 18])
  const id = sell(toy.id, 2, 23600)
  assert.equal(giveBack(id).totals.payablePaise, 11800)
  const bill = getBill(db, id)
  assert.deepEqual([bill?.lines[0].product.barcode, bill?.totals.taxablePaise, bill?.totals.cgstPaise], [CODE, 20000, 1800])
})

test("scans, searches, the item explorer and the test scanner never find it", () => {
  const { db, enter } = setup()
  const before = exploreItems(db, { ...NO_FILTERS, stockedOnly: false, text: "", scanned: false }).total
  enter(4000, "Blue toy")
  assert.equal(findByBarcode(db, CODE), null)
  assert.deepEqual([searchProducts(db, "blue toy"), searchProducts(db, "00017")], [[], []])
  assert.equal(exploreItems(db, { ...NO_FILTERS, stockedOnly: false, text: "", scanned: false }).total, before)
  assert.equal(exploreItems(db, { ...NO_FILTERS, text: CODE, scanned: true }).total, 0)
  assert.ok(listProducts(db, 1000).every((p) => p.barcode !== CODE))
})

test("the list to add has one row for each barcode sold, until the catalogue has it", () => {
  const { db, enter, sell, giveBack } = setup()
  enter(9900) // typed but never sold
  assert.deepEqual(listUnlisted(db), [])
  giveBack(sell(enter(4000).id, 3, 12000))
  sell(enter(4500, "Blue toy").id, 1, 4500)
  const [row, ...others] = listUnlisted(db)
  assert.equal(others.length, 0)
  assert.deepEqual([row.barcode, row.name, row.lowPaise, row.highPaise, row.qty], [CODE, "Blue toy", 4000, 4500, 3])
  loadCatalogue(db, [{ id: "toy", barcode: CODE, name: "Blue Toy", nameTa: null, hsn: "9503", gstRate: 5, pricePaise: 4500, imageUrl: null, category: null, subcategory: null, brand: null, food: null, stocked: true }])
  assert.deepEqual(listUnlisted(db), [])
  assert.equal(findByBarcode(db, CODE)?.id, "toy")
})

test("the sales figures show one barcode as one item, whatever prices were typed", () => {
  const { db, enter, sell } = setup()
  sell(enter(4000).id, 1, 4000)
  sell(enter(4500, "Blue toy").id, 2, 9000)
  const now = new Date()
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`
  assert.deepEqual(salesReport(db, { from: today, to: today }).topByQty, [{ productId: CODE, name: "Blue toy", byWeight: false, qty: 3, paise: 13000 }])
})

test("a price of nothing or an unknown GST rate is refused", () => {
  const { db, meena, enter } = setup()
  assert.throws(() => enter(0), /Enter the price/)
  assert.throws(() => addUnlisted(db, { barcode: CODE, name: "", pricePaise: 100, gstRate: 7 }, meena.id, null), /GST/)
})
