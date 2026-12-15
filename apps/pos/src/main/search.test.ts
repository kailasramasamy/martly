import { test } from "node:test"
import assert from "node:assert/strict"
import { openDatabase } from "./db"
import { seedSampleProducts } from "./products"
import { searchProducts } from "./search"

const db = openDatabase(":memory:")
seedSampleProducts(db)
const names = (query: string) => searchProducts(db, query).map((p) => p.name)

test("finds by any part of the English name, ignoring case", () => {
  assert.deepEqual(names("chana"), ["Chana Dal 1kg"])
  assert.deepEqual(names("GROUNDNUT"), ["PSB Cold Pressed Groundnut Oil 1L"])
})

test("every word must match, in any order", () => {
  assert.deepEqual(names("rice 5kg"), ["Sona Masoori Boiled Rice 5kg"])
  assert.deepEqual(names("5kg rice"), ["Sona Masoori Boiled Rice 5kg"])
  assert.deepEqual(names("rice 2kg"), [])
})

test("finds by Tamil name", () => {
  assert.deepEqual(names("பருப்பு"), ["Chana Dal 1kg", "Moong Dal (Yellow) 1kg"])
})

test("last digits of a barcode find the product", () => {
  assert.deepEqual(names("0084"), ["PSB Cold Pressed Groundnut Oil 1L"])
  assert.deepEqual(names("8901262252607"), ["Amul Fresh Paneer Block 200g"])
})

test("barcode endings rank above name matches", () => {
  // Ponni rice and Tata Salt have barcodes ending in 015
  const ranked = names("015")
  assert.deepEqual(ranked.slice(0, 2), ["Ponni Boiled Rice 1kg", "Tata Salt Vacuum Evaporated Iodised Salt 1kg"])
})

test("LIKE wildcards are treated as plain text, and blank input finds nothing", () => {
  assert.deepEqual(names("%"), ["Plum 1% Retinol Face Serum With Bakuchiol 20ml"])
  assert.deepEqual(names("_"), [])
  assert.deepEqual(names("   "), [])
})

test("limits the number of results", () => {
  assert.equal(searchProducts(db, "g", 3).length, 3)
})
