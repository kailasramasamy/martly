import { test } from "node:test"
import assert from "node:assert/strict"
import { NO_FILTERS } from "../shared/items"
import { getBill, listBills } from "./bills"
import { loadCatalogue } from "./catalogue"
import { openDatabase } from "./db"
import { exploreItems, itemSales } from "./items"
import { holdBill, listHeldBills, resumeHeldBill, saveCurrentBill } from "./openBills"
import { findByIds, listProducts, seedSampleProducts, setKgPrice } from "./products"
import { saveRefund } from "./refunds"
import { saveSale } from "./sales"
import { salesReport } from "./salesReport"
import { searchProducts } from "./search"
import { openShift, startShift } from "./shifts"
import { addStaff } from "./staff"

function setup() {
  const db = openDatabase(":memory:")
  seedSampleProducts(db)
  const meena = addStaff(db, { name: "Meena", role: "manager", pin: "1111" })
  startShift(db, meena.id, 0)
  const by = { staffId: meena.id, shiftId: openShift(db)?.id ?? "" }
  const [piece, other] = listProducts(db)
  const loose = setKgPrice(db, other.id, 4000)
  const sell = (lines: { productId: string; qty: number; byWeight?: boolean }[], amountPaise: number) =>
    saveSale(db, { lines, payments: [{ method: "cash", amountPaise }] }, "C1", by).id
  const giveBack = (saleId: string, qty: number) => saveRefund(db, { saleId, kind: "return", lines: [{ lineNo: 1, qty }], method: "cash", reason: "Wrong item" }, "C1", new Date(), new Date(), { ...by, approvedBy: meena.id })
  return { db, piece, other, loose, sell, giveBack }
}
const today = () => {
  const now = new Date()
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`
  return { from: day, to: day }
}

test("a bill keeps its weight and price per kilo after the item is sold by the piece again", () => {
  const { db, piece, loose, sell, giveBack } = setup()
  const id = sell([{ productId: loose.id, qty: 1250, byWeight: true }, { productId: piece.id, qty: 2 }], 10_000_00)
  setKgPrice(db, loose.id, null)
  const bill = getBill(db, id)
  assert.deepEqual([bill?.itemCount, bill?.totals.itemCount, listBills(db, "")[0].itemCount], [3, 3, 3])
  assert.deepEqual([bill?.lines[0].qty, bill?.lines[0].product.byWeight, bill?.lines[0].product.pricePaise], [1250, true, 4000])
  assert.equal(bill?.totals.grossPaise, 5000 + 2 * piece.pricePaise)
  assert.equal(giveBack(id, 500).totals.payablePaise, 2000)
  assert.throws(() => giveBack(id, 751), /Only 0\.750 kg/)
  assert.equal(giveBack(id, 750).totals.payablePaise, 3000)
})

test("grams are never taken for pieces: a bill made before the change is refused", () => {
  const { piece, loose, sell } = setup()
  assert.throws(() => sell([{ productId: loose.id, qty: 2 }], 10_000_00), /by weight now/)
  assert.throws(() => sell([{ productId: piece.id, qty: 1250, byWeight: true }], 10_000_00), /by the piece now/)
})

test("not while it is on the bill; a held bill takes it off and says so", () => {
  const { db, piece, loose } = setup()
  const line = { productId: loose.id, name: loose.name, qty: 1250, pricePaise: 4000, byWeight: true }
  const other = { productId: piece.id, name: piece.name, qty: 2, pricePaise: piece.pricePaise, byWeight: false }
  saveCurrentBill(db, { lines: [line], missed: [] })
  assert.throws(() => setKgPrice(db, loose.id, null), /on the bill now/)
  holdBill(db, { lines: [line, other], missed: [] }, "")
  const [held] = listHeldBills(db)
  assert.deepEqual([held.itemCount, held.payablePaise], [3, Math.round((5000 + 2 * piece.pricePaise) / 100) * 100])
  setKgPrice(db, loose.id, null)
  const back = resumeHeldBill(db, held.id, { lines: [], missed: [] })
  assert.equal(back?.lines.length, 1)
  assert.match(back?.changes[0] ?? "", /by the piece now and was taken off/)
})

test("a bill held before there were weights still comes back", () => {
  const { db, piece } = setup()
  db.prepare("INSERT INTO open_bills (id, note, lines, saved_at) VALUES ('old', NULL, ?, '2026-12-01')")
    .run(JSON.stringify([{ productId: piece.id, name: piece.name, qty: 2, pricePaise: piece.pricePaise }]))
  assert.equal(listHeldBills(db)[0].itemCount, 2)
  assert.deepEqual(resumeHeldBill(db, "old", { lines: [], missed: [] })?.lines, [{ product: piece, qty: 2 }])
})

test("loading the shop's list again keeps the price per kilo", () => {
  const { db, loose } = setup()
  const listed = { id: "onion", barcode: null, name: "Onion", nameTa: null, hsn: null, gstRate: 0, pricePaise: 9900, imageUrl: null, category: null, subcategory: null, brand: null, food: null, stocked: false }
  loadCatalogue(db, [listed])
  setKgPrice(db, "onion", 3000)
  loadCatalogue(db, [{ ...listed, pricePaise: 8800 }])
  const onion = findByIds(db, ["onion"]).get("onion")
  assert.deepEqual([onion?.byWeight, onion?.pricePaise], [true, 3000])
  assert.equal(setKgPrice(db, "onion", null).pricePaise, 8800)
  assert.throws(() => setKgPrice(db, loose.id, 0), /price of one kilo/)
  assert.throws(() => setKgPrice(db, "nothing", 100), /not found/)
})

test("search, the explorer and its price filter use the price per kilo", () => {
  const { db, loose } = setup()
  assert.equal(searchProducts(db, loose.name)[0].byWeight, true)
  const find = (price: "low" | "high") => exploreItems(db, { ...NO_FILTERS, text: loose.name, scanned: false, price }).items.map((i) => i.id)
  assert.deepEqual([find("low"), find("high")], [[loose.id], []])
})

test("the sales figures add up grams and rupees, less returns", () => {
  const { db, loose, sell, giveBack } = setup()
  giveBack(sell([{ productId: loose.id, qty: 1250, byWeight: true }], 5000), 250)
  const [top] = salesReport(db, today()).topByAmount
  assert.deepEqual([top.byWeight, top.qty, top.paise], [true, 1000, 4000])
  assert.deepEqual(itemSales(db, loose.id), { week: 1000, today: 1000 })
  setKgPrice(db, loose.id, null)
  assert.deepEqual(itemSales(db, loose.id), { week: 0, today: 0 })
})
