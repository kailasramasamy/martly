import { test } from "node:test"
import assert from "node:assert/strict"
import { parseBillQuery } from "./billSearch"

const today = new Date(2026, 11, 15, 18, 0)
const parse = (text: string) => parseBillQuery(text, today)
const day = (y: number, m: number, d: number) => ({ kind: "day", from: new Date(y, m - 1, d), to: new Date(y, m - 1, d + 1) })

test("tells bill numbers, amounts and dates apart", () => {
  assert.deepEqual(parse("  "), { kind: "any" })
  assert.deepEqual(parse("12"), { kind: "digits", digits: "12", paise: 1200 })
  assert.deepEqual(parse("₹508"), { kind: "amount", paise: 50800 })
  assert.deepEqual(parse("508.00"), { kind: "amount", paise: 50800 })
  assert.deepEqual(parse("C1/2627/000012"), { kind: "billNo", text: "C1/2627/000012" })
})

test("a date covers the whole local day, and without a year is never in the future", () => {
  assert.deepEqual(parse("15/12"), day(2026, 12, 15))
  assert.deepEqual(parse("1-4-26"), day(2026, 4, 1))
  assert.deepEqual(parse("31/12"), day(2025, 12, 31))
  assert.equal(parse("31/02").kind, "billNo", "not a real date")
})
