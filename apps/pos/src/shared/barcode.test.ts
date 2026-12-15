import { test } from "node:test"
import assert from "node:assert/strict"
import { ean13, isInStoreEan13, isValidEan13 } from "@martly/shared/barcodes"

test("computes EAN-13 check digit", () => {
  assert.equal(ean13("400638133393"), "4006381333931")
})

test("validates EAN-13", () => {
  assert.equal(isValidEan13("4006381333931"), true)
  assert.equal(isValidEan13("4006381333932"), false)
  assert.equal(isValidEan13("12345"), false)
})

test("in-store codes start with 2 and must be valid", () => {
  assert.equal(isInStoreEan13("2000000000015"), true)
  assert.equal(isInStoreEan13("2000000000016"), false)
  assert.equal(isInStoreEan13("8901262252607"), false)
})
