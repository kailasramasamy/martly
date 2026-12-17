import { test } from "node:test"
import assert from "node:assert/strict"
import type { CatalogueItem } from "../shared/items"
import { loadCatalogue } from "./catalogue"
import { openDatabase } from "./db"
import { checkItems, itemCheckCounts } from "./itemChecks"

const item = (id: string, over: Partial<CatalogueItem> = {}): CatalogueItem => ({
  id, barcode: `890${id}`, name: `Item ${id}`, nameTa: null, hsn: "3305", gstRate: 5, pricePaise: 6000, mrpPaise: 6000, imageUrl: "https://x/y.webp",
  category: "Hair Care", subcategory: "Shampoo", brand: null, food: null, stocked: true, ...over,
})

test("item checks list what the shop sells and is missing a GST rate, a barcode or a photo", () => {
  const db = openDatabase(":memory:")
  loadCatalogue(db, [
    item("b", { gstRate: null, hsn: null }), item("a", { gstRate: null, hsn: null, barcode: null }), item("c", { imageUrl: null }),
    item("unsold", { gstRate: null, barcode: null, imageUrl: null, stocked: false }), item("fine"),
  ])
  assert.deepEqual(itemCheckCounts(db), { changed: 0, coded: 0, barcode: 1, tax: 2, photo: 1 })
  const tax = checkItems(db, "tax")
  assert.deepEqual([tax.total, tax.items.map((i) => i.id)], [2, ["a", "b"]])
  assert.deepEqual(checkItems(db, "barcode").items.map((i) => [i.id, i.barcode, i.change]), [["a", null, null]])
  assert.deepEqual(checkItems(db, "photo").items.map((i) => i.id), ["c"])
})
