import { test } from "node:test"
import assert from "node:assert/strict"
import { NO_FILTERS, type CatalogueItem } from "../shared/items"
import { DEFAULT_SETTINGS } from "../shared/defaults"
import { isAboveMrp, savedPaise, secondId, secondPack } from "../shared/mrp"
import { buildReceipt } from "../shared/receipt"
import { getBill } from "./bills"
import { loadCatalogue } from "./catalogue"
import { openDatabase } from "./db"
import { exploreItems, itemSales } from "./items"
import { holdBill, listHeldBills, resumeHeldBill, saveCurrentBill } from "./openBills"
import { findByBarcode, findByIds, setKgPrice, setSecondPrice } from "./products"
import { saveRefund } from "./refunds"
import { saveSale } from "./sales"
import { salesReport } from "./salesReport"
import { searchProducts } from "./search"
import { openShift, startShift } from "./shifts"
import { addStaff } from "./staff"

const item = (id: string, pricePaise: number, mrpPaise: number | null): CatalogueItem => ({
  id, barcode: `890${id}`, name: `Soap ${id}`, nameTa: null, hsn: "3401", gstRate: 18, pricePaise, mrpPaise, imageUrl: null, category: null, subcategory: null, brand: null, food: null, stocked: true,
})
const OLD = { mrpPaise: 5000, pricePaise: 4800 }

function setup() {
  const db = openDatabase(":memory:")
  loadCatalogue(db, [item("1", 5500, 6000), item("2", 900, 890), item("3", 1000, null)])
  const meena = addStaff(db, { name: "Meena", role: "manager", pin: "1111" })
  startShift(db, meena.id, 0)
  const by = { staffId: meena.id, shiftId: openShift(db)?.id ?? "" }
  const sell = (lines: { productId: string; qty: number }[]) => saveSale(db, { lines, payments: [{ method: "cash", amountPaise: 100_000 }] }, "C1", by).id
  const giveBack = (saleId: string, lineNo: number) => saveRefund(db, { saleId, kind: "return", lines: [{ lineNo, qty: 1 }], method: "cash", reason: "Wrong item" }, "C1", new Date(), new Date(), { ...by, approvedBy: meena.id })
  return { db, sell, giveBack }
}

test("an item priced above its MRP can't be sold; one without an MRP can", () => {
  const { db, sell } = setup()
  const over = findByBarcode(db, "8902")
  assert.ok(over && isAboveMrp(over))
  assert.throws(() => sell([{ productId: "2", qty: 1 }]), /₹9\.00 is above the MRP ₹8\.90/)
  assert.ok(sell([{ productId: "3", qty: 1 }]))
})

test("the receipt shows MRPs and what was saved, even after the MRP changes", () => {
  const { db, sell } = setup()
  setSecondPrice(db, "1", OLD)
  const id = sell([{ productId: "1", qty: 2 }, { productId: secondId("1"), qty: 1 }, { productId: "3", qty: 1 }])
  loadCatalogue(db, [item("1", 7000, 7000)])
  setSecondPrice(db, "1", null)
  const bill = getBill(db, id)
  assert.ok(bill)
  assert.deepEqual(bill.lines.map((l) => [l.product.mrpPaise, l.product.pricePaise, l.product.barcode]), [[6000, 5500, "8901"], [5000, 4800, "8901"], [null, 1000, "8903"]])
  assert.equal(savedPaise(bill.lines), 1200)
  for (const charsPerLine of [32, 48]) {
    const text = Buffer.from(buildReceipt({ ...bill, createdAt: new Date(bill.createdAt) }, DEFAULT_SETTINGS.store, { ...DEFAULT_SETTINGS.printer, charsPerLine }, null)).toString("latin1")
    assert.match(text, /Soap 1 +MRP 60\.00/)
    assert.match(text, /Soap 1 +MRP 50\.00/)
    assert.match(text, /You saved +12\.00/)
  }
})

test("packs with the second MRP have their own row, but are one item in lists and sales figures", () => {
  const { db, sell, giveBack } = setup()
  const soap = setSecondPrice(db, "1", OLD)
  assert.deepEqual([secondPack(soap)?.pricePaise, findByBarcode(db, "8901")?.second], [4800, OLD])
  assert.equal(searchProducts(db, "soap 1").length, 1)
  assert.equal(exploreItems(db, { ...NO_FILTERS, stockedOnly: false, text: "", scanned: false }).total, 3)
  giveBack(sell([{ productId: "1", qty: 1 }, { productId: secondId("1"), qty: 3 }]), 2)
  const now = new Date()
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`
  assert.deepEqual(salesReport(db, { from: day, to: day }).topByQty, [{ productId: "1", name: "Soap 1", byWeight: false, qty: 3, paise: 5500 + 2 * 4800 }])
  assert.deepEqual(itemSales(db, "1"), { today: 3, week: 3 })
})

test("a held bill keeps the packs chosen, and loses them when that MRP is taken away", () => {
  const { db } = setup()
  const second = secondPack(setSecondPrice(db, "1", OLD))
  assert.ok(second)
  const line = { productId: second.id, name: second.name, qty: 2, pricePaise: 4800, byWeight: false }
  saveCurrentBill(db, { lines: [line], missed: [] })
  assert.throws(() => setSecondPrice(db, "1", null), /on the bill now/)
  holdBill(db, { lines: [line], missed: [] }, "")
  const [{ id }] = listHeldBills(db)
  const back = resumeHeldBill(db, id, { lines: [], missed: [] })
  assert.deepEqual(back?.lines, [{ product: second, qty: 2 }])
  holdBill(db, { lines: [line], missed: [] }, "")
  setSecondPrice(db, "1", null)
  const gone = resumeHeldBill(db, listHeldBills(db)[0].id, { lines: [], missed: [] })
  assert.deepEqual([gone?.lines, gone?.changes.length], [[], 1])
})

test("a second MRP is checked, survives a new list, and doesn't go with a price per kilo", () => {
  const { db } = setup()
  assert.throws(() => setSecondPrice(db, "1", { mrpPaise: 6000, pricePaise: 5000 }), /already/)
  assert.throws(() => setSecondPrice(db, "1", { mrpPaise: 5000, pricePaise: 5100 }), /above the MRP/)
  assert.throws(() => setSecondPrice(db, secondId("1"), OLD), /not found/)
  setSecondPrice(db, "1", OLD)
  loadCatalogue(db, [item("1", 5600, 6100)])
  assert.deepEqual(findByIds(db, ["1"]).get("1")?.second, OLD)
  assert.throws(() => setKgPrice(db, "1", 4000), /two MRPs/)
  setSecondPrice(db, "1", null)
  setSecondPrice(db, "1", OLD)
  setSecondPrice(db, "1", null)
  assert.equal(setKgPrice(db, "1", 4000).mrpPaise, null)
  assert.throws(() => setSecondPrice(db, "1", OLD), /by weight/)
})
