import { test } from "node:test"
import assert from "node:assert/strict"
import { parseBillQuery } from "./billSearch"
import { customerProblem, maskedPhone, mobileOf } from "./customers"

test("a mobile number is 10 digits from 6 to 9, with or without +91, 0, spaces and dashes", () => {
  for (const ok of ["9876543210", "98765 43210", "+91 98765-43210", "098765 43210", "6000000000"]) assert.equal(mobileOf(ok)?.length, 10, ok)
  assert.equal(mobileOf("+91 98765-43210"), "9876543210")
  for (const bad of ["5876543210", "987654321", "98765432101", "04342 123456", "abc"]) assert.equal(mobileOf(bad), null, bad)
  assert.equal(maskedPhone("9876543210"), "XXXXXX3210")
  assert.equal(customerProblem({ phone: "9876543210", name: "" }), null, "the name may be left out")
  assert.match(customerProblem({ phone: "12345", name: "" })!, /10 digits/)
})

test("a mobile number typed in Past bills finds that customer's bills; other digits stay bill numbers and amounts", () => {
  assert.deepEqual(parseBillQuery("98765 43210"), { kind: "phone", phone: "9876543210" })
  assert.equal(parseBillQuery("1234").kind, "digits")
  assert.equal(parseBillQuery("₹250").kind, "amount")
})
