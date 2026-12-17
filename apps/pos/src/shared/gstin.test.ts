import { test } from "node:test"
import assert from "node:assert/strict"
import { buyerProblem, cleanGstin, gstinProblem, stateText } from "./gstin"

// published sample GSTINs with valid check digits
const GOOD = ["33AAACR4849R1ZS", "27AAPFU0939F1ZV", "29AAGCB7383J1Z4"]

test("a GSTIN needs its shape, a known state and the right check character", () => {
  for (const g of GOOD) assert.equal(gstinProblem(g), null, g)
  assert.equal(gstinProblem(" 33aaacr4849r1zs "), null, "spaces and small letters are fine")
  assert.match(gstinProblem("33AAACR4849R1Z")!, /15 letters/)
  assert.match(gstinProblem("99AAACR4849R1ZK")!, /isn't a GSTIN/)
  assert.match(gstinProblem("33AAACR4849R1ZL")!, /is wrong/)
  assert.match(gstinProblem("33AAACR4849R1ZK")!, /is wrong/)
  assert.equal(cleanGstin("33 aaacr4849r1zs"), "33AAACR4849R1ZS")
})

test("the state comes from the first two digits; a buyer needs a name", () => {
  assert.equal(stateText("33AAACR4849R1ZS"), "Tamil Nadu (33)")
  assert.equal(stateText("27AAPFU0939F1ZV"), "Maharashtra (27)")
  assert.equal(buyerProblem({ gstin: GOOD[0], name: "Sri Murugan Stores", address: "" }), null)
  assert.match(buyerProblem({ gstin: GOOD[0], name: " ", address: "" })!, /name/)
})
