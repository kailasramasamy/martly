import { test } from "node:test"
import assert from "node:assert/strict"
import { billTotals } from "./billing"
import { applyDiscounts, isOverLimit, offPaise, parseDiscount } from "./discounts"
import { savedPaise } from "./mrp"
import type { CartLine, Product } from "./types"

const item = (id: string, pricePaise: number, gstRate = 5): Product => ({ id, barcode: id, name: id, nameTa: null, hsn: "", gstRate, pricePaise, byWeight: false, mrpPaise: null, second: null })

test("a discount is typed as a % or in rupees; empty is none", () => {
  assert.deepEqual(parseDiscount("10%"), { pct: 10 })
  assert.deepEqual(parseDiscount(" 7.5 % "), { pct: 7.5 })
  assert.deepEqual(parseDiscount("15"), { paise: 1500 })
  assert.deepEqual(parseDiscount("₹15.50"), { paise: 1550 })
  assert.deepEqual(parseDiscount(""), { paise: 0 })
  for (const bad of ["101%", "abc", "-5", "1.234", "5%%"]) assert.equal(parseDiscount(bad), null, bad)
})

test("an item's discount comes off its line, and GST is worked out on what is left", () => {
  const [line] = applyDiscounts([{ product: item("a", 10500), qty: 2, discount: { pct: 10 } }], null)
  assert.equal(offPaise(line), 2100)
  const t = billTotals([line])
  assert.equal(t.grossPaise, 18900)
  assert.equal(t.discountPaise, 2100)
  assert.equal(t.taxablePaise + t.cgstPaise + t.sgstPaise, 18900)
  assert.equal(t.taxablePaise, 18000, "₹189 with 5% GST in it is ₹180 taxable")
  assert.equal(savedPaise([line]), 2100, "You saved counts the discount")
  const [rupees] = applyDiscounts([{ product: item("a", 1000), qty: 1, discount: { paise: 5000 } }], null)
  assert.equal(offPaise(rupees), 1000, "never more than the line")
})

test("the bill's discount is shared over the lines by what is left of each, and adds up exactly", () => {
  const lines: CartLine[] = [{ product: item("a", 1050), qty: 3, discount: { paise: 150 } }, { product: item("b", 2030, 18), qty: 1 }, { product: item("c", 333), qty: 1 }]
  const out = applyDiscounts(lines, { pct: 10 })
  const left = 3000 + 2030 + 333
  assert.equal(out.reduce((s, l) => s + offPaise(l), 0), 150 + Math.round(left / 10))
  assert.ok(out.every((l) => l.off?.ofQty === l.qty))
  assert.equal(applyDiscounts(out, null)[1].off, undefined, "taking the bill's discount away again leaves none")
  assert.equal(billTotals(out).discountPaise, 150 + 536)
})

test("over the limit is more than that % of the bill before discounts", () => {
  const lines = (pct: number) => applyDiscounts([{ product: item("a", 10000), qty: 1 }], { pct })
  assert.equal(isOverLimit(lines(5), 5), false)
  assert.equal(isOverLimit(lines(5.5), 5), true)
  assert.equal(isOverLimit(lines(0), 0), false)
})
