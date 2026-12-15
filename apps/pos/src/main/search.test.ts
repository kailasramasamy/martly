import { test } from "node:test"
import assert from "node:assert/strict"
import { openDatabase } from "./db"
import { seedSampleProducts } from "./products"
import { searchProducts } from "./search"

const db = openDatabase(":memory:")
seedSampleProducts(db)
const names = (query: string) => searchProducts(db, query).map((p) => p.name)

test("finds by any part of the English name, ignoring case", () => {
  assert.deepEqual(names("dal"), ["Toor Dal 1kg"])
  assert.deepEqual(names("OIL"), ["Sunflower Oil 1L"])
})

test("every word must match, in any order", () => {
  assert.deepEqual(names("rice 5kg"), ["Sona Masoori Rice 5kg"])
  assert.deepEqual(names("5kg rice"), ["Sona Masoori Rice 5kg"])
  assert.deepEqual(names("rice 1kg"), [])
})

test("finds by Tamil name", () => {
  assert.deepEqual(names("பருப்பு"), ["Toor Dal 1kg"])
})

test("last digits of a barcode find the product", () => {
  assert.deepEqual(names("0084"), ["Biscuits 200g"])
  assert.deepEqual(names("2000000000060"), ["Bath Soap 100g"])
})

test("barcode endings rank above name matches", () => {
  // Toor Dal's barcode ends in 5; three other products only have a 5 in their name
  assert.deepEqual(names("5"), ["Toor Dal 1kg", "Sona Masoori Rice 5kg", "Tea Powder 250g", "Toothpaste 150g"])
})

test("LIKE wildcards are treated as plain text, and blank input finds nothing", () => {
  assert.deepEqual(names("%"), [])
  assert.deepEqual(names("_"), [])
  assert.deepEqual(names("   "), [])
})

test("limits the number of results", () => {
  assert.equal(searchProducts(db, "g", 3).length, 3)
})
