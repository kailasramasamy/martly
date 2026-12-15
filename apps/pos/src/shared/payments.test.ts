import assert from "node:assert/strict"
import { test } from "node:test"
import { isUpiId, paymentProblem, settle, settlementProblem, upiLink } from "./payments"

const cash = (amountPaise: number) => ({ method: "cash" as const, amountPaise })
const upi = (amountPaise: number) => ({ method: "upi" as const, amountPaise })
const card = (amountPaise: number, reference?: string) => ({ method: "card" as const, amountPaise, reference })

test("change comes only from cash given beyond the bill", () => {
  assert.deepEqual(settle(50800, [cash(100000)]), { paidPaise: 100000, duePaise: 0, changePaise: 49200 })
  assert.deepEqual(settle(50800, [cash(30000)]), { paidPaise: 30000, duePaise: 20800, changePaise: 0 })
  assert.deepEqual(settle(50800, [cash(30000), upi(20800)]), { paidPaise: 50800, duePaise: 0, changePaise: 0 })
})

test("UPI and card are charged exactly: never more than what's due", () => {
  assert.equal(paymentProblem(20800, upi(20800)), null)
  assert.equal(paymentProblem(20800, upi(20900)), "UPI can't be more than ₹208.00 due")
  assert.equal(paymentProblem(20800, card(30000)), "Card can't be more than ₹208.00 due")
  assert.equal(paymentProblem(20800, cash(50000)), null, "cash beyond due becomes change")
})

test("a barcode in the cash box is never a payment, and a free bill needs none", () => {
  assert.match(paymentProblem(50800, cash(890126225260700)) ?? "", /check the amount/)
  assert.equal(paymentProblem(50800, cash(50800 + 1_000_000)), null)
  assert.equal(settlementProblem(0, []), null)
})

test("an amount must be whole paise above zero; references are short", () => {
  assert.equal(paymentProblem(100, cash(0)), "Enter an amount")
  assert.equal(paymentProblem(100, cash(10.5)), "Enter an amount")
  assert.equal(paymentProblem(100, cash(Number.NaN)), "Enter an amount")
  assert.equal(paymentProblem(100, card(100, "x".repeat(41))), "Reference is too long")
})

test("a split settles only when everything is covered, in a sensible order", () => {
  assert.equal(settlementProblem(50800, [cash(30000), upi(20800)]), null)
  assert.equal(settlementProblem(50800, [upi(20800), cash(50000)]), null, "cash last can give change")
  assert.equal(settlementProblem(50800, [cash(30000)]), "₹208.00 still due")
  assert.equal(settlementProblem(50800, []), "₹508.00 still due")
  assert.equal(settlementProblem(50800, [cash(60000), upi(100)]), "Bill was already paid")
  assert.equal(settlementProblem(50800, [{ method: "cheque" as never, amountPaise: 50800 }]), "Unknown payment method")
})

test("UPI link carries payee, name and exact amount, escaped", () => {
  assert.equal(upiLink("psbstores@okaxis", "PSB Supermarket", 50800), "upi://pay?pa=psbstores%40okaxis&pn=PSB%20Supermarket&am=508.00&cu=INR")
  assert.ok(isUpiId("psb.stores-1@okhdfcbank"))
  for (const bad of ["", "psb", "@okaxis", "psb@", "psb stores@okaxis", "psb@ok axis"]) assert.ok(!isUpiId(bad), bad)
})
