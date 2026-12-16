import { test } from "node:test"
import assert from "node:assert/strict"
import { categoryRows, jumpCategory, MAX_ITEMS, nextKey, NO_FILTERS, PRICES, taxLabel, type CatalogueItem, type ItemQuery } from "../shared/items"
import { loadCatalogue } from "./catalogue"
import { MIGRATIONS, openDatabase } from "./db"
import { exploreItems, itemSales } from "./items"
import { findByBarcode, listProducts, seedSampleProducts } from "./products"
import { saveSale } from "./sales"
import { searchProducts } from "./search"

const item = (id: string, over: Partial<CatalogueItem> = {}): CatalogueItem => ({
  id, barcode: null, name: `Item ${id}`, nameTa: null, hsn: "3305", gstRate: 5, pricePaise: 6000, imageUrl: "https://x/y.webp",
  category: "Hair Care", subcategory: "Shampoo", brand: "Himalaya", food: null, stocked: true, ...over,
})

function setup(items: CatalogueItem[]) {
  const db = openDatabase(":memory:")
  loadCatalogue(db, items)
  const find = (query: Partial<ItemQuery> = {}) => exploreItems(db, { ...NO_FILTERS, text: "", scanned: false, ...query })
  return { db, find, ids: (query: Partial<ItemQuery> = {}) => find(query).items.map((i) => i.id) }
}

test("each list is counted with the other filters applied, not its own", () => {
  const { find } = setup([
    item("a"), item("b", { subcategory: "Oil" }), item("c", { brand: "Dove" }),
    item("d", { category: "Biscuits", subcategory: "Cream", brand: "Dove" }), item("e", { stocked: false }),
  ])
  const all = find()
  assert.equal(all.total, 4, "unconfirmed items are left out at first")
  assert.deepEqual(all.categories.map((c) => [c.name, c.count]), [["Biscuits", 1], ["Hair Care", 3]])
  const dove = find({ category: "Hair Care", brand: "Dove" })
  assert.deepEqual(dove.items.map((i) => i.id), ["c"])
  assert.deepEqual(dove.categories.map((c) => c.count), [1, 1], "other categories with this brand")
  assert.deepEqual(dove.brands, [{ name: "Dove", count: 1 }, { name: "Himalaya", count: 2 }], "other brands in this category")
  assert.equal(find({ stockedOnly: false }).total, 5)
})

test("finds by words in the name or brand, by Tamil name and by the end of a barcode", () => {
  const { ids } = setup([
    item("a", { name: "Anti Dandruff Shampoo 80ml", nameTa: "ஷாம்பு 80ml", barcode: "8901138511234" }),
    item("b", { name: "Dove Soap 100% care", brand: "Dove" }),
  ])
  assert.deepEqual(ids({ text: "himalaya dandruff" }), ["a"])
  assert.deepEqual(ids({ text: "ஷாம்பு" }), ["a"])
  assert.deepEqual(ids({ text: "1234" }), ["a"])
  assert.deepEqual(ids({ text: "100%" }), ["b"])
})

test("a scanned barcode shows its item whatever the filters say", () => {
  const { ids } = setup([item("a", { barcode: "8901138511234", stocked: false }), item("b")])
  assert.deepEqual(ids({ text: "8901138511234", category: "Biscuits", price: "top" }), ["a"])
})

test("filters by veg, price and missing details", () => {
  const { ids } = setup([
    item("egg", { food: "EGG", pricePaise: 4999 }), item("vegan", { food: "VEGAN", pricePaise: 5000 }),
    item("untaxed", { hsn: null, gstRate: null, pricePaise: 50000 }), item("photo", { imageUrl: null, barcode: "1" }),
  ])
  assert.deepEqual(ids({ food: "veg" }), ["vegan"])
  assert.deepEqual(ids({ food: "nonveg" }), ["egg"])
  assert.deepEqual(ids({ price: "low" }), ["egg"])
  assert.deepEqual(ids({ price: "mid" }), ["photo", "vegan"])
  assert.deepEqual(ids({ price: "top" }), ["untaxed"])
  assert.deepEqual(ids({ missing: "tax" }), ["untaxed"])
  assert.deepEqual(ids({ missing: "photo" }), ["photo"])
  assert.equal(ids({ missing: "barcode" }).length, 3)
})

test("long lists stop at the limit but say how many there are", () => {
  const { find } = setup(Array.from({ length: MAX_ITEMS + 5 }, (_, i) => item(`n${i}`)))
  assert.equal(find().items.length, MAX_ITEMS)
  assert.equal(find().total, MAX_ITEMS + 5)
})

test("loading again updates items; a sample product keeps its id and price", () => {
  const db = openDatabase(":memory:")
  seedSampleProducts(db)
  const sample = listProducts(db)[0]
  const before = listProducts(db, 1000).length
  loadCatalogue(db, [item("a"), item("real", { barcode: sample.barcode, pricePaise: 1 })])
  loadCatalogue(db, [item("a", { pricePaise: 7000, name: "Renamed" })])
  assert.deepEqual(findByBarcode(db, sample.barcode ?? ""), sample)
  const found = exploreItems(db, { ...NO_FILTERS, text: sample.barcode ?? "", scanned: false }).items[0]
  assert.deepEqual([found.id, found.category], [sample.id, "Hair Care"])
  assert.deepEqual(searchProducts(db, "Renamed").map((p) => [p.id, p.pricePaise]), [["a", 7000]])
  assert.equal((db.prepare("SELECT COUNT(*) AS n FROM products").get() as { n: number }).n, before + 1)
})

test("billing search puts items the shop stocks first", () => {
  const { db } = setup([item("a", { name: "Shampoo A", stocked: false }), item("b", { name: "Best Shampoo" })])
  assert.deepEqual(searchProducts(db, "shampoo").map((p) => p.id), ["b", "a"])
})

test("units sold today and in the last seven days", () => {
  const { db } = setup([item("a")])
  for (const daysAgo of [0, 1, 6, 7]) {
    const sale = saveSale(db, { lines: [{ productId: "a", qty: 2 }], payments: [{ method: "cash", amountPaise: 12000 }] }, "C1")
    const now = new Date()
    db.prepare("UPDATE sales SET created_at = ? WHERE id = ?").run(new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo).toISOString(), sale.id)
  }
  assert.deepEqual(itemSales(db, "a"), { week: 6, today: 2 })
  assert.deepEqual(itemSales(db, "none"), { week: 0, today: 0 })
})

test("a product without a barcode can be sold, and a missing GST rate isn't shown as 0%", () => {
  const { db, find } = setup([item("a", { hsn: null, gstRate: null })])
  saveSale(db, { lines: [{ productId: "a", qty: 1 }], payments: [{ method: "cash", amountPaise: 6000 }] }, "C1")
  assert.equal(taxLabel(find().items[0]), "GST not set")
  assert.equal(taxLabel({ hsn: "0713", gstRate: 0 }), "HSN 0713 · GST 0%")
  assert.equal(taxLabel({ hsn: "", gstRate: 18 }), "HSN not set · GST 18%")
})

test("existing bills still refer to their products after the products table is rebuilt", () => {
  assert.ok(MIGRATIONS.length >= 8)
  const { db } = setup([item("a")])
  saveSale(db, { lines: [{ productId: "a", qty: 1 }], payments: [{ method: "cash", amountPaise: 6000 }] }, "C1")
  assert.throws(() => db.prepare("DELETE FROM products WHERE id = 'a'").run(), /FOREIGN KEY/)
  assert.deepEqual(db.pragma("foreign_key_check"), [])
})

test("category rows open only the chosen category; jumping skips its subcategories", () => {
  const categories = [
    { name: "A", count: 3, subcategories: [{ name: "a1", count: 1 }, { name: "a2", count: 2 }] },
    { name: "B", count: 1, subcategories: [{ name: "b1", count: 1 }] },
  ]
  const rows = categoryRows(categories, "A")
  assert.deepEqual(rows.map((r) => r.subcategory ?? r.category), [null, "A", "a1", "a2", "B"])
  assert.equal(rows[0].count, 4)
  assert.equal(jumpCategory(rows, 1, 1), 4)
  assert.equal(jumpCategory(rows, 3, -1), 1)
  assert.equal(jumpCategory(rows, 4, 1), 4)
  assert.equal(nextKey(PRICES, "top"), "any")
})

test("a known GST rate is charged even when the HSN is missing", () => {
  const { db } = setup([item("a", { hsn: null, gstRate: 18, pricePaise: 11800 })])
  const sale = saveSale(db, { lines: [{ productId: "a", qty: 1 }], payments: [{ method: "cash", amountPaise: 11800 }] }, "C1")
  assert.equal(sale.totals.taxablePaise, 10000)
})

test("barcodes that were swapped or moved in Martly follow their items", () => {
  const { db } = setup([item("p", { barcode: "9" }), item("q", { barcode: "8" }), item("z", { barcode: "1" })])
  loadCatalogue(db, [item("Anew", { barcode: "1" }), item("p", { barcode: "8" }), item("q", { barcode: "9" }), item("z")])
  assert.deepEqual(["1", "8", "9"].map((code) => findByBarcode(db, code)?.id), ["Anew", "p", "q"])
})

test("an item listed again under a new id is updated in place", () => {
  const { db } = setup([item("old", { barcode: "8901", pricePaise: 5000 })])
  for (const pricePaise of [6000, 6500]) loadCatalogue(db, [item("new", { barcode: "8901", pricePaise })])
  assert.deepEqual([findByBarcode(db, "8901")?.id, findByBarcode(db, "8901")?.pricePaise], ["old", 6500])
})

test("a relisted item is still the same one after its barcode is corrected, and its old listing can come back", () => {
  const { db, ids } = setup([item("old", { barcode: "111" })])
  loadCatalogue(db, [item("new", { barcode: "111" })])
  loadCatalogue(db, [item("new", { barcode: "222" })])
  assert.deepEqual([ids(), findByBarcode(db, "222")?.id, findByBarcode(db, "111")], [["old"], "old", null])
  for (let i = 0; i < 2; i++) loadCatalogue(db, [item("old", { barcode: "333" }), item("new", { barcode: "222" })])
  assert.equal(findByBarcode(db, "222")?.id, "old")
  assert.equal(ids().length, 2)
  assert.ok(findByBarcode(db, "333"))
})

test("two listings never end up on the same item", () => {
  const { db, ids } = setup([item("old", { barcode: "111" })])
  loadCatalogue(db, [item("new", { barcode: "111" })])
  loadCatalogue(db, [item("newer", { barcode: "111" }), item("old", { barcode: "333" })])
  assert.equal(ids().length, 2)
  assert.equal(findByBarcode(db, "111")?.id, "old")
  assert.ok(findByBarcode(db, "333"))
})

test("a barcode on two items stays on the first and is reported", () => {
  const { db } = setup([])
  assert.deepEqual(loadCatalogue(db, [item("a", { barcode: "5" }), item("b", { barcode: "5" })]), ["5"])
  assert.equal(findByBarcode(db, "5")?.id, "a")
  assert.equal(searchProducts(db, "Item").length, 2)
})

test("an unknown scan never shows an item with a similar barcode", () => {
  const { ids } = setup([item("a", { barcode: "8901138511234" })])
  assert.deepEqual(ids({ text: "1234", scanned: true }), [])
  assert.deepEqual(ids({ text: "8901138511234", scanned: true }), ["a"])
})

test("billing search puts whole words before letters inside a word", () => {
  const { db } = setup([item("a", { name: "Licorice Candy" }), item("b", { name: "Sona Rice 5kg" })])
  assert.deepEqual(searchProducts(db, "rice").map((p) => p.id), ["b", "a"])
})

test("which item keeps a row doesn't depend on the order of the list", () => {
  for (const reverse of [false, true]) {
    const db = openDatabase(":memory:")
    const item = (id: string, barcode: string) => ({ id, barcode, name: id, nameTa: null, hsn: null, gstRate: 5, pricePaise: 100, imageUrl: null, category: null, subcategory: null, brand: null, food: null, stocked: true })
    loadCatalogue(db, [item("old", "111")])
    loadCatalogue(db, [item("new", "111")])
    const next = [item("old", "333"), item("newer", "111")]
    loadCatalogue(db, reverse ? next.reverse() : next)
    assert.deepEqual(db.prepare("SELECT listing_id AS l, barcode AS b FROM products WHERE id = 'old'").get(), { l: "newer", b: "111" })
    db.close()
  }
})
