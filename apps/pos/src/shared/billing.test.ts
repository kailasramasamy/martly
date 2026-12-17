import { test } from "node:test"
import assert from "node:assert/strict"
import { addToCart, billTotals, financialYearCode, invoiceNumber, lineTotals } from "./billing"
import type { Product } from "./types"

const product = (id: string, pricePaise: number, gstRate: number): Product => ({
  id, barcode: id, name: id, nameTa: null, hsn: "0000", gstRate, pricePaise, byWeight: false, mrpPaise: null, second: null,
})

test("splits GST-inclusive amount into taxable value and equal halves", () => {
  const t = lineTotals({ product: product("a", 11800, 18), qty: 1 })
  assert.deepEqual(t, { amountPaise: 11800, taxablePaise: 10000, cgstPaise: 900, sgstPaise: 900 })
})

test("odd tax paise goes to SGST so halves always add up", () => {
  const t = lineTotals({ product: product("a", 10501, 5), qty: 1 })
  assert.equal(t.taxablePaise + t.cgstPaise + t.sgstPaise, 10501)
})

test("bill rounds payable to the nearest rupee", () => {
  const lines = [{ product: product("a", 4550, 5), qty: 1 }, { product: product("b", 2420, 0), qty: 2 }]
  const t = billTotals(lines)
  assert.equal(t.grossPaise, 9390)
  assert.equal(t.payablePaise, 9400)
  assert.equal(t.roundOffPaise, 10)
  assert.equal(t.itemCount, 3)
})

test("scanning the same product again increases quantity", () => {
  const p = product("a", 100, 0)
  const lines = addToCart(addToCart([], p), p)
  assert.equal(lines.length, 1)
  assert.equal(lines[0].qty, 2)
})

test("financial year starts in April", () => {
  assert.equal(financialYearCode(new Date(2026, 2, 31)), "2526")
  assert.equal(financialYearCode(new Date(2026, 3, 1)), "2627")
})

test("invoice number fits the 16-character GST limit", () => {
  assert.equal(invoiceNumber("C1", new Date(2026, 11, 15), 123), "C1/2627/000123")
  assert.throws(() => invoiceNumber("COUNTER1", new Date(2026, 11, 15), 1), RangeError)
})
