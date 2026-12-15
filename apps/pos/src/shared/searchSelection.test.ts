import { test } from "node:test"
import assert from "node:assert/strict"
import { defaultSelection, moveSelection } from "./searchSelection"

test("a full barcode is looked up exactly, other text pre-selects the top match", () => {
  assert.equal(defaultSelection("2000000000084", 1), -1)
  assert.equal(defaultSelection("0084", 1), 0)
  assert.equal(defaultSelection("dal", 3), 0)
  assert.equal(defaultSelection("dal", 0), -1)
})

test("arrow keys wrap around and start from either end", () => {
  assert.equal(moveSelection(-1, 1, 3), 0)
  assert.equal(moveSelection(-1, -1, 3), 2)
  assert.equal(moveSelection(2, 1, 3), 0)
  assert.equal(moveSelection(0, -1, 3), 2)
  assert.equal(moveSelection(0, 1, 0), -1)
})
