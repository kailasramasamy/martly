import { test } from "node:test"
import assert from "node:assert/strict"
import { decodeEscPos } from "./escpos/decoder"
import { buildRecoverySlip, codeText } from "./recoverySlip"
import { DEFAULT_SETTINGS } from "./defaults"

test("the recovery slip shows the code in groups of four and fits the paper", () => {
  assert.equal(codeText("123456789012"), "1234 5678 9012")
  for (const charsPerLine of [32, 48]) {
    const printer = { ...DEFAULT_SETTINGS.printer, charsPerLine }
    const out = decodeEscPos(buildRecoverySlip("123456789012", DEFAULT_SETTINGS.store, printer, null)).flatMap((op) => (op.type === "text" ? [op.text] : []))
    assert.ok(out.includes("MANAGER RECOVERY CODE") && out.includes("1234 5678 9012"))
    assert.ok(out.some((t) => t.includes("press F2")))
    assert.ok(out.every((t) => t.length <= charsPerLine), out.find((t) => t.length > charsPerLine))
  }
})
