import { test } from "node:test"
import assert from "node:assert/strict"
import { differenceText, parseCash, type CashMovement, type ShiftReport } from "./cash"
import { DEFAULT_SETTINGS } from "./defaults"
import { decodeEscPos } from "./escpos/decoder"
import { buildMovementSlip, buildShiftSlip } from "./shiftSlip"

const { store, printer } = DEFAULT_SETTINGS
const at = new Date(2026, 11, 16, 9).toISOString()
const movement: CashMovement = { id: "m1", kind: "out", amountPaise: 25000, reason: "Paid a supplier", createdAt: at, staffName: "Ravi", approvedBy: "Meena", printed: false }
const report: ShiftReport = {
  id: "s1", staffId: "r", staffName: "Ravi", openedAt: at, openingPaise: 50000, isCounted: true, closedAt: at, closedBy: "Meena", approvedBy: "Meena", countedPaise: 60000,
  counts: [55000, 60000], billCount: 3, phoneBills: 2, points: { paid: 0, back: 0 }, sales: { cash: 60000, upi: 20000, card: 10000 }, returns: { count: 1, paise: 10000 }, cancelled: { count: 0, paise: 0 },
  undone: { count: 0, paise: 0 }, refunds: { cash: 10000, upi: 0, card: 0 }, movements: [movement], drawerOpenings: 2,
  changes: { noSale: 1, takenOff: 4, takenOffPaise: 23000, cleared: 1, clearedPaise: 41000 }, expectedPaise: 75000, printed: false,
}
const texts = (bytes: Uint8Array) => decodeEscPos(bytes).flatMap((op) => (op.type === "text" ? [op.text] : []))

test("the shift summary shows totals, the difference, every count and who accepted it", () => {
  for (const charsPerLine of [32, 48]) {
    const out = texts(buildShiftSlip(report, store, { ...printer, charsPerLine }, null))
    for (const part of ["SHIFT SUMMARY", "Cashier: Ravi", "Sales (3 bills)", "With customer's phone: 2", "Returns: 1", "Counted 2 times", "Counted by: Meena", "Accepted by manager: Meena", "Opened without a sale: 2", "No sale, with a reason: 1"]) assert.ok(out.some((t) => t.includes(part)), part)
    assert.ok(out.some((t) => /^Items taken off: 4\s+230\.00$/.test(t)) && out.some((t) => /^Bills cleared: 1\s+410\.00$/.test(t)))
    assert.ok(out.some((t) => /^Should be there\s+750\.00$/.test(t)) && out.some((t) => /^Difference\s+150\.00 short$/.test(t)))
    assert.ok(!out.some((t) => t.includes("cancelled:")), "nothing cancelled, so no line")
    assert.ok(out.every((t) => t.length <= charsPerLine && !t.includes("?")), out.find((t) => t.length > charsPerLine))
  }
  assert.ok(texts(buildShiftSlip({ ...report, printed: true }, store, printer, null)).includes("** DUPLICATE **"))
  assert.ok(!texts(buildShiftSlip({ ...report, drawerOpenings: 0 }, store, printer, null)).some((t) => t.includes("without a sale")), "never opened, so no line")
})

test("the slip for cash taken out names the person, the reason and the amount", () => {
  const out = texts(buildMovementSlip(movement, store, printer, null))
  for (const part of ["CASH TAKEN OUT", "By: Ravi", "Reason: Paid a supplier", "Approved by: Meena", "250.00"]) assert.ok(out.some((t) => t.includes(part)), part)
  assert.ok(!out.some((t) => t.includes("DUPLICATE")))
  assert.ok(texts(buildMovementSlip({ ...movement, printed: true }, store, printer, null)).includes("** DUPLICATE **"))
})

test("amounts typed for the drawer", () => {
  assert.deepEqual(["1250", "0", "10.5", "0.29", "", "-5", "1e3", "8901234567890", "99999999"].map(parseCash), [125000, 0, 1050, 29, null, null, null, null, null])
  assert.deepEqual([0, -5000, 5000].map(differenceText), ["Exact", "₹50.00 short", "₹50.00 extra"])
})
