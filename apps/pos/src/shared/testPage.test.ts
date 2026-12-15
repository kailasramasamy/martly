import { test } from "node:test"
import assert from "node:assert/strict"
import { DEFAULT_SETTINGS } from "./defaults"
import { decodeEscPos } from "./escpos/decoder"
import { buildTestPage, ruler } from "./testPage"

test("ruler counts columns", () => {
  assert.equal(ruler(12), "123456789012")
})

test("test page decodes and ends with a cut", () => {
  const ops = decodeEscPos(buildTestPage({ ...DEFAULT_SETTINGS.printer, paperDots: 510 }, null))
  assert.ok(ops.some((op) => op.type === "text" && op.text === ruler(48)))
  assert.deepEqual(ops.at(-1), { type: "cut" })
})
