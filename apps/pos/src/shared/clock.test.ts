import { test } from "node:test"
import assert from "node:assert/strict"
import { clockStatus } from "./clock"

const at = (text: string) => new Date(text)

test("a clock behind the last bill, or before 2026, stops billing", () => {
  const last = at("2026-12-17T16:10:00+05:30")
  assert.match(clockStatus(at("2026-12-16T09:00:00+05:30"), last).problem ?? "", /earlier than the last bill/)
  assert.match(clockStatus(at("2025-01-01T09:00:00+05:30"), null).problem ?? "", /Fix the date and time/)
  // a few minutes back, as when the internet time corrects it, is fine
  assert.deepEqual(clockStatus(at("2026-12-17T16:06:00+05:30"), last), { problem: null, note: null })
})

test("a long gap since the last bill is only a note", () => {
  const last = at("2026-12-17T16:10:00+05:30")
  assert.deepEqual(clockStatus(at("2026-12-20T09:00:00+05:30"), last), { problem: null, note: null })
  const later = clockStatus(at("2026-12-21T09:00:00+05:30"), last)
  assert.equal(later.problem, null)
  assert.match(later.note ?? "", /the last bill was 17 Dec 2026/)
  assert.deepEqual(clockStatus(at("2026-12-21T09:00:00+05:30"), null), { problem: null, note: null })
})
