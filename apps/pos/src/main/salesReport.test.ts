import { test } from "node:test"
import assert from "node:assert/strict"
import type { Payment } from "../shared/payments"
import { averageBillPaise, netPaise } from "../shared/salesReport"
import { openDatabase } from "./db"
import { listProducts, seedSampleProducts } from "./products"
import { saveRefund, undoReturn } from "./refunds"
import { saveSale } from "./sales"
import { salesReport } from "./salesReport"
import { openShift, shiftReport, startShift } from "./shifts"
import { addStaff } from "./staff"

const day = (d: number) => ({ from: `2026-12-${d}`, to: `2026-12-${d}` })

/** Two items at ₹100 and ₹30; bills and refunds are put at any time, as the clock would have had it */
function setup() {
  const db = openDatabase(":memory:")
  seedSampleProducts(db)
  const [rice, soap] = listProducts(db)
  const price = db.prepare("UPDATE products SET price_paise = ?, name = ? WHERE id = ?")
  price.run(10000, "Rice", rice.id)
  price.run(3000, "Soap", soap.id)
  const meena = addStaff(db, { name: "Meena", role: "manager", pin: "1111" })
  const ravi = addStaff(db, { name: "Ravi", role: "cashier", pin: "2222" })
  startShift(db, ravi.id, 0)
  const shiftId = openShift(db)?.id ?? ""
  const sell = (at: Date, items: [string, number][], payments: Payment[], staffId: string | null = ravi.id) => {
    const { id } = saveSale(db, { lines: items.map(([productId, qty]) => ({ productId, qty })), payments }, "C1", staffId ? { staffId, shiftId } : undefined)
    db.prepare("UPDATE sales SET created_at = ? WHERE id = ?").run(at.toISOString(), id)
    return id
  }
  const giveBack = (at: Date, saleId: string, kind: "return" | "cancel", qty = 1) =>
    saveRefund(db, { saleId, kind, lines: [{ lineNo: 1, qty }], method: "cash", reason: kind === "return" ? "Wrong item" : "Billed twice" }, "C1", at, at, { staffId: meena.id, shiftId, approvedBy: meena.id })
  return { db, rice, soap, meena, ravi, shiftId, sell, giveBack }
}
const at = (d: number, hour: number, minute = 0) => new Date(2026, 11, d, hour, minute)

test("a day has its own bills only, from midnight to midnight, and a return counts on the day it was made", () => {
  const { db, rice, sell, giveBack } = setup()
  const sold = sell(at(14, 23, 59), [[rice.id, 3]], [{ method: "upi", amountPaise: 30000 }])
  sell(at(15, 0), [[rice.id, 1]], [{ method: "cash", amountPaise: 50000 }])
  giveBack(at(15, 10), sold, "return", 2)
  const [monday, tuesday] = [salesReport(db, day(14)), salesReport(db, day(15))]
  assert.deepEqual([monday.billCount, netPaise(monday), monday.topByQty[0].qty], [1, 30000, 3])
  assert.deepEqual([tuesday.billCount, tuesday.sales.cash, netPaise(tuesday)], [1, 10000, -10000], "the cash kept, not the ₹500 handed over")
  assert.deepEqual(tuesday.topByQty, [], "more came back than was sold")
  const both = salesReport(db, { from: "2026-12-14", to: "2026-12-15" })
  assert.deepEqual([both.billCount, netPaise(both), both.topByQty[0].qty, both.sales.upi], [2, 20000, 2, 30000])
})

test("cancelled bills, undone returns, hours, cashiers and top items", () => {
  const { db, rice, soap, meena, sell, giveBack } = setup()
  sell(at(15, 9, 5), [[rice.id, 1], [soap.id, 5]], [{ method: "upi", amountPaise: 20000 }, { method: "cash", amountPaise: 5000 }])
  const twice = sell(at(15, 9, 59), [[rice.id, 4]], [{ method: "cash", amountPaise: 40000 }])
  const mistake = sell(at(15, 18), [[rice.id, 2]], [{ method: "card", amountPaise: 20000 }], null)
  giveBack(at(15, 10), twice, "cancel")
  const refund = giveBack(at(15, 18, 5), mistake, "return")
  undoReturn(db, { saleId: mistake, refundId: refund.id, method: "cash", reason: "Wrong quantity" }, at(15, 18, 6), at(15, 18, 6), { staffId: meena.id, shiftId: openShift(db)?.id ?? "", approvedBy: meena.id })

  const report = salesReport(db, day(15))
  assert.deepEqual([report.billCount, report.cancelled, report.returns, report.undone], [3, { count: 1, paise: 40000 }, { count: 1, paise: 10000 }, { count: 1, paise: 10000 }])
  assert.deepEqual([netPaise(report), averageBillPaise(report)], [45000, 22500])
  assert.deepEqual(report.hours, [{ hour: 9, billCount: 1, paise: 25000 }, { hour: 18, billCount: 1, paise: 20000 }])
  assert.deepEqual(report.people, [
    { name: "Ravi", billCount: 2, phoneBills: 0, soldPaise: 65000, givenBackPaise: 0 },
    { name: null, billCount: 1, phoneBills: 0, soldPaise: 20000, givenBackPaise: 0 },
    { name: "Meena", billCount: 0, phoneBills: 0, soldPaise: 0, givenBackPaise: 40000 },
  ])
  assert.deepEqual(report.topByAmount.map((i) => [i.name, i.qty, i.paise]), [["Rice", 3, 30000], ["Soap", 5, 15000]])
  assert.deepEqual(report.topByQty.map((i) => i.name), ["Soap", "Rice"])
})

test("a cancellation confirmed after midnight doesn't spoil the next day's average", () => {
  const { db, rice, sell, giveBack } = setup()
  const late = sell(at(14, 22), [[rice.id, 5]], [{ method: "upi", amountPaise: 50000 }])
  saveRefund(db, { saleId: late, kind: "cancel", lines: [], method: "upi", reason: "Billed twice" }, "C1", at(15, 8), at(14, 22, 5))
  for (const hour of [9, 10]) sell(at(15, hour), [[rice.id, 1]], [{ method: "cash", amountPaise: 10000 }])
  const report = salesReport(db, day(15))
  assert.deepEqual([netPaise(report), averageBillPaise(report)], [-30000, 10000])
  assert.throws(() => giveBack(at(15, 11), late, "cancel"), /cancelled/)
})

test("a shift and the days it ran over have the same money", () => {
  const { db, rice, shiftId, sell, giveBack } = setup()
  const id = sell(at(15, 9), [[rice.id, 2]], [{ method: "cash", amountPaise: 20000 }])
  giveBack(at(15, 10), id, "return")
  const [shift, report] = [shiftReport(db, shiftId), salesReport(db, day(15))]
  assert.ok(shift)
  for (const key of ["billCount", "sales", "refunds", "returns"] as const) assert.deepEqual(report[key], shift[key])
})

test("nothing sold, and days that can't be", () => {
  const { db } = setup()
  const empty = salesReport(db, day(15))
  assert.deepEqual([empty.billCount, netPaise(empty), averageBillPaise(empty), empty.hours], [0, 0, null, []])
  for (const days of [{ from: "2026-12-15", to: "2026-12-14" }, { from: "2026-02-31", to: "2026-03-01" }, { from: "", to: "" }]) {
    assert.throws(() => salesReport(db, days), /first and last day/)
  }
})
