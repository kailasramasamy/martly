import { test } from "node:test"
import assert from "node:assert/strict"
import { openDatabase } from "./db"
import { listProducts, seedSampleProducts } from "./products"
import { saveSale } from "./sales"
import { getSettings, saveSettings } from "./settings"

test("a new counter has no code; one that has billed keeps the code on its bills", () => {
  const db = openDatabase(":memory:")
  seedSampleProducts(db)
  assert.equal(getSettings(db).store.counterCode, "")
  const product = listProducts(db)[0]
  const amountPaise = Math.round(product.pricePaise / 100) * 100
  saveSale(db, { lines: [{ productId: product.id, qty: 1 }], payments: [{ method: "cash", amountPaise }] }, "C1")
  assert.equal(getSettings(db).store.counterCode, "C1")
})

test("settings that can't work are not saved", () => {
  const db = openDatabase(":memory:")
  const settings = getSettings(db)
  assert.throws(() => saveSettings(db, settings), /its own code/)
  saveSettings(db, { ...settings, store: { ...settings.store, counterCode: "C2" } })
  assert.equal(getSettings(db).store.counterCode, "C2")
})
