import { test } from "node:test"
import assert from "node:assert/strict"
import { addMissed, billedAlready, missedText, needsApproval, setMissedQty, unlistedId, unlistedProblem } from "./unlisted"

test("another scan of the same missing item counts on its row; zero removes it", () => {
  const one = addMissed([], "111", 1)
  const two = addMissed(addMissed(one, "222", 6), "111", 1)
  assert.deepEqual(two, [{ barcode: "111", qty: 2 }, { barcode: "222", qty: 6 }])
  assert.deepEqual(setMissedQty(two, "111", 0), [{ barcode: "222", qty: 6 }])
  assert.equal(missedText(one), "1 item not billed")
  assert.equal(missedText(two), "8 items not billed")
})

test("a price and one of the GST rates are needed; only a price over ₹1,000 needs a manager", () => {
  const input = { barcode: "111", name: "", pricePaise: 4000, gstRate: 5 }
  assert.equal(unlistedProblem(input), null)
  assert.match(unlistedProblem({ ...input, pricePaise: 0 }) ?? "", /price/)
  assert.match(unlistedProblem({ ...input, pricePaise: 40.5 }) ?? "", /price/)
  assert.match(unlistedProblem({ ...input, gstRate: 12 }) ?? "", /GST/)
  assert.match(unlistedProblem({ ...input, barcode: " " }) ?? "", /barcode/)
  assert.deepEqual([needsApproval(100_000), needsApproval(100_001)], [false, true])
})

test("only an item billed at a typed price on this bill is found again by its barcode", () => {
  const product = { id: unlistedId("x"), barcode: "111", name: "Toy", nameTa: null, hsn: "", gstRate: 5, pricePaise: 4000, byWeight: false, mrpPaise: null, second: null }
  assert.equal(billedAlready([{ product, qty: 1 }], "111"), product)
  assert.equal(billedAlready([{ product, qty: 1 }], "222"), undefined)
  assert.equal(billedAlready([{ product: { ...product, id: "p1" }, qty: 1 }], "111"), undefined)
})
