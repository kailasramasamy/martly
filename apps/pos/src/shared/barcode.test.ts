import { test } from "node:test"
import assert from "node:assert/strict"
import { ean13, isValidEan13 } from "./barcode"

test("computes EAN-13 check digit", () => {
  assert.equal(ean13("400638133393"), "4006381333931")
})

test("validates EAN-13", () => {
  assert.equal(isValidEan13("4006381333931"), true)
  assert.equal(isValidEan13("4006381333932"), false)
  assert.equal(isValidEan13("12345"), false)
})
