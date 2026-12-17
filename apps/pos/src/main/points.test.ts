import { test } from "node:test"
import assert from "node:assert/strict"
import { mostPoints, pointsBack, spendProblem, type PointsRules } from "../shared/points"
import { getBill } from "./bills"
import { openDatabase } from "./db"
import { balanceOf } from "./points"
import { listProducts, seedSampleProducts } from "./products"
import { saveRefund, undoReturn } from "./refunds"
import { saveSale } from "./sales"
import { salesReport } from "./salesReport"

const rules: PointsRules = { on: true, perHundred: 1, minSpend: 10, maxPct: 50 }
const lakshmi = { phone: "9876543210", name: "Lakshmi" }

function setup() {
  const db = openDatabase(":memory:")
  seedSampleProducts(db)
  const [item] = listProducts(db)
  db.prepare("UPDATE products SET price_paise = 10000, mrp_paise = 10000 WHERE id = ?").run(item.id)
  const sell = (qty: number, cashPaise: number, pointsSpent?: number) =>
    saveSale(db, { lines: [{ productId: item.id, qty }], payments: [{ method: "cash", amountPaise: cashPaise }], customer: lakshmi, ...(pointsSpent ? { pointsSpent } : {}) }, "C1", undefined, undefined, rules)
  return { db, sell }
}

test("the rules: a share of the bill, at least some points, never more than the balance", () => {
  assert.equal(mostPoints(300, 20000, rules), 100, "50% of ₹200")
  assert.equal(mostPoints(30, 20000, rules), 30)
  assert.match(spendProblem(5, 30, 20000, rules)!, /At least 10/)
  assert.match(spendProblem(40, 30, 20000, rules)!, /has 30 points/)
  assert.match(spendProblem(20, 30, 2000, rules)!, /At most 10 points/)
  assert.equal(spendProblem(0, 0, 2000, { ...rules, on: false }), null, "no points spent is always fine")
  const bill = { totals: { payablePaise: 20000 }, points: { spent: 10, earned: 1, balance: 1 }, refunds: [{ pointsBack: 5, undo: null }] }
  assert.equal(pointsBack(bill, 10000, "return"), 5, "half the bill back: half its points")
  assert.equal(pointsBack(bill, 10000, "cancel"), 5, "only what is left")
  assert.equal(pointsBack({ totals: { payablePaise: 0 }, points: null, refunds: [] }, 0, "return"), 0, "a bill that came to ₹0")
})

test("points are earned on money paid, spent on a bill, and returns, undos and cancels put the balance right", () => {
  const { db, sell } = setup()
  assert.deepEqual(sell(10, 100000).points, { spent: 0, earned: 10, balance: 10 }, "₹1000: 10 points")
  assert.throws(() => sell(2, 20000, 5), /At least 10/)
  const second = sell(2, 19000, 10)
  assert.deepEqual(second.points, { spent: 10, earned: 1, balance: 1 }, "₹200 less 10 points: ₹190 paid, 1 point")
  const back = saveRefund(db, { saleId: second.id, kind: "return", lines: [{ lineNo: 1, qty: 1 }], method: "cash", reason: "Other reason" }, "C1")
  assert.equal(back.pointsBack, 5, "half the items: half the points")
  assert.equal(balanceOf(db, lakshmi.phone), 5, "1 + 5 back, less the 1 point the ₹95 had earned")
  undoReturn(db, { saleId: second.id, refundId: back.id, method: "cash", reason: "Wrong item chosen" })
  assert.equal(balanceOf(db, lakshmi.phone), 1)
  saveRefund(db, { saleId: second.id, kind: "cancel", lines: [], method: "cash", reason: "Other reason" }, "C1")
  assert.equal(balanceOf(db, lakshmi.phone), 10, "as before the second bill")
  assert.equal(getBill(db, second.id)!.refunds.at(-1)!.pointsBack, 10)
  const today = new Date().toLocaleDateString("en-CA")
  const day = salesReport(db, { from: today, to: today })
  assert.deepEqual([day.sales.cash, day.refunds.cash, day.points], [119000, 19000, { paid: 1000, back: 1000 }], "points are never counted as cash")
})

test("no points without the customer's phone", () => {
  const { db } = setup()
  const [item] = listProducts(db)
  assert.throws(() => saveSale(db, { lines: [{ productId: item.id, qty: 1 }], payments: [{ method: "cash", amountPaise: 9000 }], pointsSpent: 10 }, "C1", undefined, undefined, rules), /customer's phone/)
  assert.equal(saveSale(db, { lines: [{ productId: item.id, qty: 1 }], payments: [{ method: "cash", amountPaise: 10000 }] }, "C1", undefined, undefined, rules).points, null)
})
