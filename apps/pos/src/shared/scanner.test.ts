import { test } from "node:test"
import assert from "node:assert/strict"
import { createScanDetector } from "./scanner"

const feed = (keys: string, gapMs: number) => {
  const d = createScanDetector()
  let t = 1000
  let result: string | null = null
  for (const k of [...keys, "Enter"]) {
    result = d.push(k, t)
    t += gapMs
  }
  return result
}

test("fast burst ending in Enter is a scan", () => {
  assert.equal(feed("8901234567890", 5), "8901234567890")
})

test("human typing speed is not a scan", () => {
  assert.equal(feed("8901234567890", 120), null)
})

test("too short a burst is not a scan", () => {
  assert.equal(feed("12", 5), null)
})

test("Shift for a capital letter doesn't break a scan", () => {
  const d = createScanDetector()
  const keys = ["Shift", "P", "Shift", "S", "B", "1", "2"]
  keys.forEach((k, i) => d.push(k, 1000 + i * 5))
  assert.equal(d.push("Enter", 1035), "PSB12")
})
