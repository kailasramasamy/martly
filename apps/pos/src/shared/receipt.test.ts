import { test } from "node:test"
import assert from "node:assert/strict"
import { billTotals } from "./billing"
import { DEFAULT_SETTINGS } from "./defaults"
import { decodeEscPos } from "./escpos/decoder"
import { buildReceipt, twoColumns } from "./receipt"

const product = { id: "p1", barcode: "1", name: "Toor Dal 1kg", nameTa: "துவரம் பருப்பு", hsn: "0713", gstRate: 5, pricePaise: 16500 }

test("two columns fill the exact width", () => {
  assert.equal(twoColumns("Item", "10.00", 12), "Item   10.00")
  assert.equal(twoColumns("A very long item name", "10.00", 12), "A very 10.00")
})

test("receipt decodes and no text line exceeds the paper width", () => {
  const lines = [{ product, qty: 2 }]
  const data = { invoiceNo: "C1/2627/000001", createdAt: new Date(), lines, totals: billTotals(lines), tenderedPaise: 50000 }
  const { printer, store } = DEFAULT_SETTINGS
  const ops = decodeEscPos(buildReceipt(data, store, printer, null))
  const texts = ops.flatMap((op) => (op.type === "text" ? [op] : []))
  assert.ok(texts.some((op) => op.text.includes("C1/2627/000001")))
  assert.ok(texts.every((op) => op.text.length <= printer.charsPerLine))
  assert.deepEqual(ops.slice(-2), [{ type: "cut" }, { type: "drawer" }])
})
