import { test } from "node:test"
import assert from "node:assert/strict"
import { addToCart, setLineQty } from "./billing"
import { cartKeyAction, parseQtyPrefix } from "./cartKeys"

test("quantity prefix before a scan, a search, or on its own", () => {
  assert.deepEqual(parseQtyPrefix("6*8901262252607"), { qty: 6, rest: "8901262252607" })
  assert.deepEqual(parseQtyPrefix("12 * dal"), { qty: 12, rest: "dal" })
  assert.deepEqual(parseQtyPrefix("6*"), { qty: 6, rest: "" })
  assert.deepEqual(parseQtyPrefix("8901262252607"), { qty: null, rest: "8901262252607" })
})

test("zero, over 9999 or a missing number is not a quantity", () => {
  assert.deepEqual(parseQtyPrefix("0*"), { qty: null, rest: "0*" })
  assert.deepEqual(parseQtyPrefix("10000*5"), { qty: null, rest: "10000*5" })
  assert.deepEqual(parseQtyPrefix("*5"), { qty: null, rest: "*5" })
})

test("arrows and page keys move the highlight and stop at the ends", () => {
  assert.deepEqual(cartKeyAction("ArrowUp", true, 3, 10), { type: "move", index: 2 })
  assert.deepEqual(cartKeyAction("ArrowDown", false, 9, 10), { type: "move", index: 9 })
  assert.deepEqual(cartKeyAction("PageUp", true, 3, 10), { type: "move", index: 0 })
  assert.deepEqual(cartKeyAction("PageDown", true, 3, 20), { type: "move", index: 11 })
  assert.deepEqual(cartKeyAction("End", true, 0, 10), { type: "move", index: 9 })
  assert.deepEqual(cartKeyAction("ArrowUp", true, -1, 10), { type: "move", index: 9 }, "nothing chosen: start at the last line")
})

test("editing keys act on the cart only while the barcode box is empty", () => {
  assert.deepEqual(cartKeyAction("+", true, 0, 2), { type: "qty", delta: 1 })
  assert.deepEqual(cartKeyAction("-", true, 0, 2), { type: "qty", delta: -1 })
  assert.deepEqual(cartKeyAction("Delete", true, 0, 2), { type: "remove" })
  assert.deepEqual(cartKeyAction(" ", true, 0, 2), { type: "zoom" })
  assert.deepEqual(cartKeyAction("%", true, 0, 2), { type: "discount" })
  assert.equal(cartKeyAction("%", false, 0, 2), null, "a % typed in the box stays text")
  for (const key of ["+", "-", "Delete", " ", "Home", "End", "Escape"]) assert.equal(cartKeyAction(key, false, 0, 2), null, key)
})

test("an empty cart ignores cart keys, and digits are never cart keys", () => {
  assert.equal(cartKeyAction("ArrowUp", true, 0, 0), null)
  assert.equal(cartKeyAction("5", true, 0, 3), null)
  assert.equal(cartKeyAction("Enter", true, 0, 3), null)
})

test("adding with a quantity, and setting a quantity to zero removes the line", () => {
  const p = { id: "a", barcode: "1", name: "A", nameTa: null, hsn: "0713", gstRate: 0, pricePaise: 100, byWeight: false, mrpPaise: null, second: null }
  const lines = addToCart(addToCart([], p, 6), p)
  assert.equal(lines[0].qty, 7)
  assert.equal(setLineQty(lines, "a", 3)[0].qty, 3)
  assert.deepEqual(setLineQty(lines, "a", 0), [])
})

