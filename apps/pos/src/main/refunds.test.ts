import { test } from "node:test"
import assert from "node:assert/strict"
import { creditNoteNumber, creditNoteSeries, daysSince, refundTotals, undoableReturn, type RefundInput } from "../shared/refunds"
import type { BillTotals } from "../shared/types"
import { getBill, listBills, markPrinted, unprintedBills } from "./bills"
import { openDatabase } from "./db"
import { itemSales } from "./items"
import { approveMoney, confirmMoney, dropMoney, pendingMoney } from "./pendingMoney"
import { listProducts, seedSampleProducts } from "./products"
import { saveRefund, undoReturn } from "./refunds"
import { saveSale } from "./sales"

/** Two items at awkward prices: 3 × ₹10.50 (5% GST) and 1 × ₹20.30 → ₹51.80, payable ₹52 */
function setup() {
  const db = openDatabase(":memory:")
  seedSampleProducts(db)
  const [a, b] = listProducts(db)
  db.prepare("UPDATE products SET price_paise = 1050, gst_rate = 5 WHERE id = ?").run(a.id)
  db.prepare("UPDATE products SET price_paise = 2030, gst_rate = 18 WHERE id = ?").run(b.id)
  const sale = saveSale(db, { lines: [{ productId: a.id, qty: 3 }, { productId: b.id, qty: 1 }], payments: [{ method: "cash", amountPaise: 10000 }] }, "C1")
  const give = (over: Partial<RefundInput>, now?: Date) =>
    saveRefund(db, { saleId: sale.id, kind: "return", lines: [], method: "cash", reason: "Other reason", ...over }, "C1", now)
  const bill = () => getBill(db, sale.id) ?? assert.fail("bill is gone")
  return { db, a, b, sale, give, bill }
}

test("returns in parts give back exactly what the bill cost, tax and rounding included", () => {
  const { sale, give, bill } = setup()
  const parts = [give({ lines: [{ lineNo: 1, qty: 1 }] }), give({ lines: [{ lineNo: 1, qty: 1 }] }), give({ lines: [{ lineNo: 1, qty: 1 }, { lineNo: 2, qty: 1 }] })]
  for (const name of Object.keys(sale.totals) as (keyof BillTotals)[]) {
    assert.equal(parts.reduce((sum, p) => sum + p.totals[name], 0), sale.totals[name], name)
  }
  assert.ok(parts.every((p) => p.totals.payablePaise % 100 === 0), "whole rupees each time")
  assert.deepEqual(parts.map((p) => p.number), ["1", "2", "3"].map((n) => creditNoteNumber(creditNoteSeries("C1", new Date()), Number(n))))
  assert.equal(bill().returnedPaise, sale.totals.payablePaise)
  assert.throws(() => give({ lines: [{ lineNo: 1, qty: 1 }] }), /Everything on this bill has been returned/)
})

test("the refund uses the price on the bill, not today's", () => {
  const { db, b, give } = setup()
  db.prepare("UPDATE products SET price_paise = 9900 WHERE id = ?").run(b.id)
  assert.equal(give({ lines: [{ lineNo: 2, qty: 1 }] }).totals.grossPaise, 2030)
})

test("never more than was sold, and nothing is saved when refused", () => {
  const { db, give, bill } = setup()
  give({ lines: [{ lineNo: 1, qty: 2 }] })
  assert.throws(() => give({ lines: [{ lineNo: 1, qty: 2 }] }), /Only 1 of/)
  assert.throws(() => give({ lines: [{ lineNo: 1, qty: 1 }, { lineNo: 1, qty: 1 }] }), /Only 1 of/)
  for (const lines of [[], [{ lineNo: 9, qty: 1 }], [{ lineNo: 1, qty: 0 }], [{ lineNo: 1, qty: 0.5 }]]) assert.throws(() => give({ lines }), /Choose the items/)
  assert.throws(() => give({ lines: [{ lineNo: 1, qty: 1 }], reason: "" }), /reason/)
  assert.equal(bill().refunds.length, 1)
  assert.match(give({ lines: [{ lineNo: 1, qty: 1 }] }).number ?? "", /0002$/, "refused tries use no number")
  assert.equal((db.prepare("SELECT COUNT(*) AS n FROM outbox WHERE kind = 'sale.returned'").get() as { n: number }).n, 2)
})

test("a bill can be cancelled once, on the same day, and keeps its number", () => {
  const { db, sale, give, bill } = setup()
  const tomorrow = new Date(Date.now() + 86_400_000)
  assert.throws(() => give({ kind: "cancel", reason: "Billed twice" }, tomorrow), /Only today's bills/)
  const refund = give({ kind: "cancel", reason: "Billed twice" })
  assert.deepEqual([refund.number, refund.totals], [null, sale.totals])
  assert.equal(bill().cancelled, true)
  assert.equal(bill().invoiceNo, sale.invoiceNo)
  assert.equal(listBills(db, "")[0].cancelled, true)
  assert.throws(() => give({ kind: "cancel", reason: "Billed twice" }), /is cancelled/)
  assert.throws(() => give({ lines: [{ lineNo: 1, qty: 1 }] }), /is cancelled/)
})

test("money moved by hand: approving saves nothing, confirming saves once, even after midnight or a restart", () => {
  const { db, sale, give, bill } = setup()
  db.prepare("UPDATE sales SET created_at = ?").run(new Date(2026, 11, 16, 23, 30).toISOString())
  const input: RefundInput = { saleId: sale.id, kind: "cancel", lines: [], method: "upi", reason: "Billed twice" }
  approveMoney(db, { action: "refund", input }, "C1", new Date(2026, 11, 16, 23, 59))
  assert.deepEqual([bill().refunds.length, pendingMoney(db)?.paise, pendingMoney(db)?.invoiceNo], [0, sale.totals.payablePaise, sale.invoiceNo])
  assert.throws(() => give(input, new Date(2026, 11, 17, 0, 5)), /Only today's/, "without approval it is too late")
  const refund = confirmMoney(db, "C1", new Date(2026, 11, 17, 0, 5))
  assert.deepEqual([refund.kind, bill().refunds.length, pendingMoney(db)], ["cancel", 1, null])
  assert.throws(() => confirmMoney(db, "C1"), /Nothing is waiting/)
})

test("money that didn't move leaves nothing behind; an undo is approved the same way", () => {
  const { db, sale, give, bill } = setup()
  const now = new Date(2026, 11, 16, 23, 59)
  const note = give({ lines: [{ lineNo: 1, qty: 1 }] }, now)
  const request = { action: "undo" as const, input: { saleId: sale.id, refundId: note.id, method: "card" as const, reason: "Wrong quantity" } }
  approveMoney(db, request, "C1", now)
  dropMoney(db)
  assert.deepEqual([pendingMoney(db), bill().refunds[0].undo], [null, null])
  assert.throws(() => approveMoney(db, request, "C1", new Date(2026, 11, 17)), /Only today's/)
  approveMoney(db, request, "C1", now)
  assert.equal(confirmMoney(db, "C1", new Date(2026, 11, 17, 0, 1)).undo?.method, "card")
})

test("returns keep the order they were saved in when the clock is set back", () => {
  const { db, sale, give, bill } = setup()
  const at = (hour: number) => new Date(2026, 11, 16, hour)
  give({ lines: [{ lineNo: 1, qty: 1 }] }, at(15))
  const second = give({ lines: [{ lineNo: 1, qty: 1 }] }, at(14))
  assert.equal(undoableReturn(bill(), at(14))?.id, second.id)
  undoReturn(db, { saleId: sale.id, refundId: second.id, method: "cash", reason: "Wrong quantity" }, at(14))
  give({ lines: [{ lineNo: 1, qty: 2 }, { lineNo: 2, qty: 1 }] }, at(16))
  assert.equal(bill().returnedPaise, sale.totals.payablePaise)
})

test("sync events carry Martly's own id for the item", () => {
  const { db, a, give } = setup()
  db.prepare("UPDATE products SET listing_id = 'martly-1' WHERE id = ?").run(a.id)
  saveSale(db, { lines: [{ productId: a.id, qty: 1 }], payments: [{ method: "cash", amountPaise: 2000 }] }, "C1")
  give({ lines: [{ lineNo: 1, qty: 1 }] })
  const rows = db.prepare("SELECT payload FROM outbox ORDER BY rowid DESC LIMIT 2").all() as { payload: string }[]
  assert.deepEqual(rows.map((r) => (JSON.parse(r.payload) as { lines: { listingId: string }[] }).lines[0].listingId), ["martly-1", "martly-1"])
})

test("undoing a return: the latest first, same day, once, and the parts still add up exactly", () => {
  const { db, a, sale, give, bill } = setup()
  const first = give({ lines: [{ lineNo: 1, qty: 1 }] })
  const second = give({ lines: [{ lineNo: 2, qty: 1 }] })
  const undo = (refundId: string, now?: Date) => undoReturn(db, { saleId: sale.id, refundId, method: "cash", reason: "Wrong item chosen" }, now)
  assert.throws(() => undo(first.id), /latest return/)
  assert.throws(() => undo(second.id, new Date(Date.now() + 86_400_000)), /Only today's/)
  const undone = undo(second.id)
  assert.equal(undone.number, second.number, "the credit note keeps its number")
  assert.throws(() => undo(second.id), /latest return/)
  assert.equal(bill().returnedPaise, first.totals.payablePaise)
  const rest = give({ lines: [{ lineNo: 1, qty: 2 }, { lineNo: 2, qty: 1 }] })
  assert.equal(first.totals.payablePaise + rest.totals.payablePaise, sale.totals.payablePaise)
  assert.match(rest.number ?? "", /0003$/, "a cancelled number is not used again")
  undo(rest.id)
  undo(first.id)
  assert.deepEqual([bill().returnedPaise, itemSales(db, a.id).today], [0, 3])
  assert.equal(give({ kind: "cancel", reason: "Billed twice" }).kind, "cancel", "nothing is returned any more")
  assert.throws(() => undo(first.id), /latest return/)
})

test("an undone return asks for its own slip, not the credit note", () => {
  const { db, sale, give, bill } = setup()
  markPrinted(db, sale.id)
  const note = give({ lines: [{ lineNo: 1, qty: 1 }] })
  const { undo } = undoReturn(db, { saleId: sale.id, refundId: note.id, method: "upi", reason: "Wrong quantity" })
  assert.deepEqual(unprintedBills(db), [`cancelled credit note ${note.number}`])
  markPrinted(db, undo?.id ?? "")
  assert.deepEqual([unprintedBills(db), bill().refunds[0].undo?.printed, bill().refunds[0].undo?.method], [[], true, "upi"])
})

test("a bill with returned items can't be cancelled", () => {
  const { give } = setup()
  give({ lines: [{ lineNo: 1, qty: 1 }] })
  assert.throws(() => give({ kind: "cancel", reason: "Billed twice" }), /were returned/)
})

test("units sold leave out returns and cancelled bills", () => {
  const { db, a, give } = setup()
  give({ lines: [{ lineNo: 1, qty: 2 }] })
  assert.deepEqual(itemSales(db, a.id), { week: 1, today: 1 })
  const other = setup()
  other.give({ kind: "cancel", reason: "Billed twice" })
  assert.deepEqual(itemSales(other.db, other.a.id), { week: 0, today: 0 })
})

test("refund slips that never printed are brought up; a cancelled bill's receipt isn't", () => {
  const { db, sale, give, bill } = setup()
  const note = give({ lines: [{ lineNo: 1, qty: 1 }] })
  assert.deepEqual(unprintedBills(db), [sale.invoiceNo, note.number])
  markPrinted(db, sale.id)
  markPrinted(db, note.id)
  assert.deepEqual(unprintedBills(db), [])
  assert.equal(bill().refunds[0].printed, true)
  assert.equal(listBills(db, note.number ?? "").length, 1, "found by credit note number")
  const other = setup()
  other.give({ kind: "cancel", reason: "Billed twice" })
  assert.deepEqual(unprintedBills(other.db), [`cancellation of ${other.sale.invoiceNo}`])
})

test("credit note numbers stay within 16 characters; days are counted by the calendar", () => {
  assert.equal(creditNoteNumber(creditNoteSeries("C100", new Date(2026, 11, 16)), 1), "C100/CN2627/0001")
  assert.throws(() => creditNoteNumber("C100/CN2627", 10000), /too long/)
  assert.equal(daysSince(new Date(2026, 11, 9, 23, 50).toISOString(), new Date(2026, 11, 16, 0, 10)), 7)
  assert.equal(refundTotals([], [], []).payablePaise, 0)
})

test("a discounted bill gives back what was paid: part of a line gets its share of the discount", () => {
  const db = openDatabase(":memory:")
  seedSampleProducts(db)
  const [a, b] = listProducts(db)
  db.prepare("UPDATE products SET price_paise = 1000, gst_rate = 5 WHERE id = ?").run(a.id)
  db.prepare("UPDATE products SET price_paise = 2000, gst_rate = 18 WHERE id = ?").run(b.id)
  const sale = saveSale(db, { lines: [{ productId: a.id, qty: 3, discount: { pct: 10 } }, { productId: b.id, qty: 1 }], billDiscount: { paise: 200 }, payments: [{ method: "cash", amountPaise: 5000 }] }, "C1")
  assert.equal(sale.totals.discountPaise, 300 + 200)
  assert.equal(sale.totals.payablePaise, 4500)
  const bill = getBill(db, sale.id)!
  assert.equal(bill.totals.discountPaise, 500)
  const give = (lines: { lineNo: number; qty: number }[]) => saveRefund(db, { saleId: sale.id, kind: "return", lines, method: "cash", reason: "Other reason" }, "C1")
  const first = give([{ lineNo: 1, qty: 1 }])
  const rest = give([{ lineNo: 1, qty: 2 }, { lineNo: 2, qty: 1 }])
  assert.ok(first.totals.grossPaise < 1000, "one of three, after its share of the discounts")
  assert.equal(first.totals.grossPaise + rest.totals.grossPaise, sale.totals.grossPaise)
  assert.equal(first.totals.discountPaise + rest.totals.discountPaise, 500)
  assert.equal(getBill(db, sale.id)!.refunds[0].totals.discountPaise, first.totals.discountPaise, "kept with the return")
})
