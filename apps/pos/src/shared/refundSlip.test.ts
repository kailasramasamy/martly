import { test } from "node:test"
import assert from "node:assert/strict"
import { billTotals } from "./billing"
import { DEFAULT_SETTINGS } from "./defaults"
import { decodeEscPos } from "./escpos/decoder"
import { buildRefundSlip, buildUndoSlip } from "./refundSlip"
import { refundTotals, type Refund } from "./refunds"
import type { SavedBill } from "./types"

const product = { id: "p1", barcode: "1", name: "Toor Dal 1kg", nameTa: null, hsn: "0713", gstRate: 5, pricePaise: 16500, byWeight: false, mrpPaise: null, second: null }
const lines = [{ product, qty: 3 }]
const bill: SavedBill = {
  id: "b1", invoiceNo: "C1/2627/000001", createdAt: new Date(2026, 11, 16).toISOString(), payablePaise: 49500, itemCount: 3,
  methods: ["cash"], printed: true, cashier: "Ravi", cancelled: false, returnedPaise: 0, buyer: null, customer: null, points: null, lines, totals: billTotals(lines), payments: [], refunds: [],
}

function slip(over: Partial<Refund>, on = bill, printer = DEFAULT_SETTINGS.printer, asUndo = false): string[] {
  const refund: Refund = {
    id: "r1", kind: "return", number: "C1/CN2627/0001", createdAt: new Date(2026, 11, 17).toISOString(), reason: "Wrong item",
    method: "upi", totals: refundTotals(lines, [0], [2]), lines: [{ lineNo: 1, qty: 2 }], printed: false, by: "Ravi", approvedBy: "Meena", undo: null, pointsBack: 0, ...over,
  }
  const ops = decodeEscPos(refund.undo && asUndo
    ? buildUndoSlip(refund, refund.undo, on, DEFAULT_SETTINGS.store, printer, null)
    : buildRefundSlip(refund, on, DEFAULT_SETTINGS.store, printer, null))
  return ops.flatMap((op) => (op.type === "text" ? [op.text] : []))
}

test("a credit note shows its number, the bill, what came back, the refund and how it was given", () => {
  const texts = slip({})
  for (const part of ["CREDIT NOTE", "No: C1/CN2627/0001", "Bill: C1/2627/000001", "Toor Dal 1kg", "Given back by UPI", "Reason: Wrong item", "Cashier: Ravi", "Approved by: Meena"]) {
    assert.ok(texts.some((t) => t.includes(part)), part)
  }
  assert.ok(texts.some((t) => /^REFUND\s+330\.00$/.test(t)))
  assert.ok(texts.every((t) => t.length <= DEFAULT_SETTINGS.printer.charsPerLine))
  assert.ok(!texts.some((t) => t.includes("DUPLICATE")))
})

test("a cancelled bill's slip has no credit note number; later copies are duplicates", () => {
  const texts = slip({ kind: "cancel", number: null, printed: true })
  assert.ok(texts.includes("BILL CANCELLED"))
  assert.ok(texts.includes("** DUPLICATE **"))
  assert.ok(!texts.some((t) => t.includes("No:")))
})

test("the longest numbers are whole on the narrowest paper", () => {
  const texts = slip({ number: "C100/CN2627/0001" }, { ...bill, invoiceNo: "C100/2627/000012" }, { ...DEFAULT_SETTINGS.printer, charsPerLine: 32 })
  assert.ok(texts.some((t) => t.includes("C100/2627/000012")) && texts.some((t) => t.includes("C100/CN2627/0001")))
  assert.ok(texts.every((t) => t.length <= 32), texts.find((t) => t.length > 32))
})

test("an undone return has its own slip, and a late copy of its credit note says it is cancelled", () => {
  const undo = { id: "u1", createdAt: new Date(2026, 11, 17).toISOString(), reason: "Wrong item chosen", method: "cash" as const, printed: false, by: "Ravi", approvedBy: "Meena" }
  const texts = slip({ undo }, bill, DEFAULT_SETTINGS.printer, true)
  for (const part of ["CREDIT NOTE CANCELLED", "No: C1/CN2627/0001", "Taken back by Cash", "Reason: Wrong item chosen"]) assert.ok(texts.some((t) => t.includes(part)), part)
  assert.ok(texts.some((t) => /^TAKEN BACK\s+330\.00$/.test(t)), "the amount is whole")
  assert.ok(slip({ undo }).includes("** CANCELLED **"))
})
