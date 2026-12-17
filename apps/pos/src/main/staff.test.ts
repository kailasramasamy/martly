import { test } from "node:test"
import assert from "node:assert/strict"
import type { CashCount } from "../shared/cash"
import { getBill, markPrinted, unprintedBills } from "./bills"
import { openDatabase } from "./db"
import { approveMoney, confirmMoney } from "./pendingMoney"
import { hashPin } from "./pin"
import { listProducts, seedSampleProducts } from "./products"
import { saveRefund, undoReturn } from "./refunds"
import { saveSale } from "./sales"
import { counterSession } from "./session"
import { closeShift, countShift, moveCash, openShift, shiftReport, shiftsToPrint, slipsToPrint, startShift } from "./shifts"
import { addFirstManager, addStaff, approvingManager, changeStaff, listStaff, logIn } from "./staff"

function setup() {
  const db = openDatabase(":memory:")
  seedSampleProducts(db)
  const [product] = listProducts(db)
  db.prepare("UPDATE products SET price_paise = 10000, gst_rate = 5 WHERE id = ?").run(product.id)
  const manager = addStaff(db, { name: "Meena", role: "manager", pin: "1111" })
  const ravi = addStaff(db, { name: "Ravi", role: "cashier", pin: "2222" })
  const kumar = addStaff(db, { name: "Kumar", role: "cashier", pin: "2222" })
  return { db, product, manager, ravi, kumar, session: counterSession(db) }
}
const cash = (rupees: number): CashCount => ({ notes: { 100: Math.floor(rupees / 100) }, coinsPaise: (rupees % 100) * 100 })

test("login needs the person's own PIN; five wrong ones lock only that person, also after a restart", () => {
  const { db, ravi, kumar } = setup()
  assert.equal(logIn(db, ravi.id, "2222", 0).name, "Ravi")
  for (let i = 0; i < 5; i++) assert.throws(() => logIn(db, ravi.id, "0000", 0), /Wrong PIN/)
  assert.throws(() => logIn(db, ravi.id, "2222", 0), /Try again in 60 seconds/)
  assert.equal(logIn(db, kumar.id, "2222", 0).name, "Kumar")
  assert.equal(logIn(db, ravi.id, "2222", 60_000).name, "Ravi")
  for (let i = 0; i < 5; i++) assert.throws(() => logIn(db, ravi.id, "0000", 100_000), /Wrong PIN/)
  assert.throws(() => logIn(db, ravi.id, "2222", -1e12), /60 minutes/, "a clock set back never locks for longer than an hour")
  changeStaff(db, ravi.id, { role: "cashier", active: true, pin: "3333" })
  assert.equal(logIn(db, ravi.id, "3333", 100_000).name, "Ravi", "a new PIN from a manager unlocks")
  assert.doesNotMatch(JSON.stringify(db.prepare("SELECT pin FROM staff").all()), /"(1111|2222|3333)/)
})

test("only a manager's PIN approves, and it says which manager", () => {
  const { db, manager } = setup()
  assert.throws(() => approvingManager(db, "2222"), /Wrong PIN/)
  assert.equal(approvingManager(db, "1111").id, manager.id)
  assert.throws(() => addStaff(db, { name: "Selvi", role: "manager", pin: "1111" }), /different one/)
  const selvi = addStaff(db, { name: "Selvi", role: "manager", pin: "4444" })
  assert.equal(approvingManager(db, "4444").name, "Selvi")
  changeStaff(db, selvi.id, { role: "manager", active: false, pin: null })
  assert.throws(() => approvingManager(db, "4444"), /Wrong PIN/, "someone who left can't approve")
})

test("the list keeps at least one manager, no double names, and a new manager gets a new PIN", () => {
  const { db, manager, ravi } = setup()
  assert.throws(() => changeStaff(db, manager.id, { role: "cashier", active: true, pin: null }), /at least one manager/)
  assert.throws(() => changeStaff(db, manager.id, { role: "manager", active: false, pin: null }), /at least one manager/)
  assert.throws(() => addStaff(db, { name: " ravi ", role: "cashier", pin: "9999" }), /already/)
  assert.throws(() => changeStaff(db, ravi.id, { role: "manager", active: true, pin: null }), /new PIN/)
  assert.throws(() => changeStaff(db, ravi.id, { role: "manager", active: true, pin: "1111" }), /different one/)
  changeStaff(db, ravi.id, { role: "cashier", active: false, pin: null })
  assert.equal(listStaff(db).length, 3)
  assert.throws(() => logIn(db, ravi.id, "2222"), /can't log in/)
})

test("nobody bills without a login and a shift; the next cashier closes the open one first, a manager needn't", () => {
  const { db, manager, ravi, kumar, session } = setup()
  assert.throws(() => session.stamp(), /Log in first/)
  session.logIn(ravi.id, "2222")
  assert.throws(() => session.stamp(), /Start a shift/)
  assert.throws(() => session.requireManager(), /Only a manager/)
  startShift(db, ravi.id, 50000)
  assert.equal(session.stamp().staffId, ravi.id)
  session.logIn(kumar.id, "2222")
  assert.equal(session.read().mustClose, true)
  assert.throws(() => session.stamp(), /Ravi's shift has to be counted/)
  assert.throws(() => startShift(db, kumar.id, 0), /Ravi's shift is still open/)
  session.logIn(manager.id, "1111")
  assert.deepEqual([session.stamp().staffId, session.stamp().shiftId], [manager.id, openShift(db)?.id])
  session.logInAs(ravi, new Date(Date.now() + 86_400_000))
  assert.equal(session.read().mustClose, true, "a shift left open overnight is closed first")
})

test("expected cash: opening, cash kept from sales, refunds, undone returns, cash in and out", () => {
  const { db, product, manager, ravi } = setup()
  startShift(db, ravi.id, 50000)
  const by = { staffId: ravi.id, shiftId: openShift(db)?.id ?? "" }
  const sell = (qty: number, payments: { method: "cash" | "upi" | "card"; amountPaise: number }[]) => saveSale(db, { lines: [{ productId: product.id, qty }], payments }, "C1", by)
  const first = sell(3, [{ method: "cash", amountPaise: 50000 }]) // ₹300, ₹200 change
  sell(5, [{ method: "upi", amountPaise: 20000 }, { method: "cash", amountPaise: 30000 }])
  sell(1, [{ method: "card", amountPaise: 10000 }])
  const approved = { ...by, approvedBy: manager.id }
  const give = (qty: number, method: "cash" | "upi") =>
    saveRefund(db, { saleId: first.id, kind: "return", lines: [{ lineNo: 1, qty }], method, reason: "Wrong item" }, "C1", new Date(), new Date(), approved)
  give(1, "cash")
  const wrong = give(1, "cash")
  undoReturn(db, { saleId: first.id, refundId: wrong.id, method: "cash", reason: "Wrong item chosen" }, new Date(), new Date(), approved)
  give(1, "upi")
  moveCash(db, { kind: "in", amountPaise: 100000, reason: "Change from the bank" }, by)
  moveCash(db, { kind: "out", amountPaise: 25000, reason: "Paid a supplier" }, by)
  const report = shiftReport(db, by.shiftId) ?? assert.fail("no shift")
  assert.deepEqual(report.sales, { cash: 60000, upi: 20000, card: 10000 })
  assert.deepEqual(report.refunds, { cash: 10000, upi: 10000, card: 0 })
  assert.deepEqual([report.billCount, report.returns.count, report.undone.count], [3, 3, 1])
  assert.equal(report.expectedPaise, 50000 + 60000 - 10000 + 100000 - 25000)
  const saved = getBill(db, first.id)
  assert.deepEqual([saved?.cashier, saved?.refunds[0].by, saved?.refunds[0].approvedBy, saved?.refunds[1].undo?.approvedBy], ["Ravi", "Ravi", "Meena", "Meena"])
  assert.throws(() => moveCash(db, { kind: "out", amountPaise: 0, reason: "Paid a supplier" }, by), /amount/)
})

test("closing: every count is kept, a small difference is fine, a large one needs a manager", () => {
  const { db, manager, ravi, kumar } = setup()
  startShift(db, ravi.id, 100000)
  const never = () => assert.fail("asked for a manager")
  assert.throws(() => closeShift(db, ravi.id, 10000, never), /Count the cash first/)
  assert.deepEqual(countShift(db, cash(750), 10000), { countedPaise: 75000, expectedPaise: 100000, differencePaise: -25000, needsManager: true })
  assert.throws(() => closeShift(db, ravi.id, 10000, () => approvingManager(db, "2222").id), /Wrong PIN/)
  assert.ok(openShift(db), "still open")
  assert.equal(countShift(db, cash(1101), 10000).needsManager, true, "extra cash counts too")
  assert.equal(countShift(db, cash(900), 10000).needsManager, false)
  const closed = closeShift(db, ravi.id, 10000, never)
  assert.deepEqual([closed.counts, closed.countedPaise, closed.closedBy, closed.approvedBy], [[75000, 110100, 90000], 90000, "Ravi", null])
  startShift(db, kumar.id, 0)
  countShift(db, cash(500), 10000)
  assert.equal(closeShift(db, ravi.id, 10000, () => approvingManager(db, "1111").id).approvedBy, manager.name)
  assert.deepEqual([shiftsToPrint(db).map((r) => r.staffName), openShift(db)], [["Ravi", "Kumar"], null])
  assert.throws(() => countShift(db, cash(1), 10000), /No shift is open/)
  startShift(db, ravi.id, 0)
  assert.throws(() => countShift(db, { notes: { 500: -1 }, coinsPaise: 0 }, 10000), /Check the count/)
})

test("money confirmed after a restart stays with the person and manager who started it", () => {
  const { db, product, manager, ravi } = setup()
  startShift(db, ravi.id, 0)
  const by = { staffId: ravi.id, shiftId: openShift(db)?.id ?? "" }
  const sale = saveSale(db, { lines: [{ productId: product.id, qty: 1 }], payments: [{ method: "upi", amountPaise: 10000 }] }, "C1", by)
  approveMoney(db, { action: "refund", input: { saleId: sale.id, kind: "return", lines: [{ lineNo: 1, qty: 1 }], method: "upi", reason: "Wrong item" } }, "C1", new Date(), { ...by, approvedBy: manager.id })
  confirmMoney(db, "C1")
  const refund = getBill(db, sale.id)?.refunds[0]
  assert.deepEqual([refund?.by, refund?.approvedBy], ["Ravi", "Meena"])
  assert.equal(shiftReport(db, by.shiftId)?.refunds.upi, 10000)
})

test("a second approval can't replace a refund that still needs an answer", () => {
  const { db, product } = setup()
  const sale = saveSale(db, { lines: [{ productId: product.id, qty: 2 }], payments: [{ method: "upi", amountPaise: 20000 }] }, "C1")
  const ask = () => approveMoney(db, { action: "refund", input: { saleId: sale.id, kind: "return", lines: [{ lineNo: 1, qty: 1 }], method: "upi", reason: "Wrong item" } }, "C1")
  ask()
  assert.throws(ask, /still needs an answer/)
  confirmMoney(db, "C1")
  ask()
})

test("whoever closes another's shift can bill on the one they start next", () => {
  const { db, ravi, kumar, session } = setup()
  startShift(db, ravi.id, 0)
  session.logIn(kumar.id, "2222")
  countShift(db, cash(0), 10000)
  closeShift(db, kumar.id, 10000, () => assert.fail())
  startShift(db, kumar.id, 0)
  assert.equal(session.read().mustClose, false)
  assert.equal(session.stamp().staffId, kumar.id)
})

test("no cashier has a manager's PIN, whichever of them comes first", () => {
  const { db, ravi } = setup()
  assert.throws(() => addStaff(db, { name: "Arun", role: "cashier", pin: "1111" }), /different one/)
  assert.throws(() => addStaff(db, { name: "Arun", role: "manager", pin: "2222" }), /different one/)
  changeStaff(db, ravi.id, { role: "cashier", active: false, pin: null })
  assert.throws(() => changeStaff(db, ravi.id, { role: "cashier", active: true, pin: null }), /new PIN/)
  assert.throws(() => changeStaff(db, ravi.id, { role: "cashier", active: true, pin: "1111" }), /different one/)
})

test("a counter that had a manager PIN asks for it to set up the first manager", () => {
  const db = openDatabase(":memory:")
  db.prepare("INSERT INTO settings (key, value) VALUES ('manager_pin', ?)").run(hashPin("7777"))
  assert.equal(counterSession(db).read().hadPin, true)
  assert.throws(() => addFirstManager(db, "Ravi", "2222", "0000"), /Wrong PIN/)
  assert.equal(addFirstManager(db, "Meena", "1111", "7777").role, "manager")
  assert.equal(counterSession(db).read().hadPin, false)
  assert.throws(() => addFirstManager(db, "Ravi", "2222", "7777"), /already/)
})

test("a manager logging in ends a lock that wrong guesses put on approvals", () => {
  const { db, manager } = setup()
  for (let i = 0; i < 5; i++) assert.throws(() => approvingManager(db, "0000", 0), /Wrong PIN/)
  assert.throws(() => approvingManager(db, "1111", 0), /Too many/)
  logIn(db, manager.id, "1111", 0)
  assert.equal(approvingManager(db, "1111", 0).id, manager.id)
})

test("a shift summary that never printed is brought up until it has", () => {
  const { db, ravi } = setup()
  startShift(db, ravi.id, 0)
  assert.equal(openShift(db)?.isCounted, false)
  countShift(db, cash(0), 10000)
  assert.equal(openShift(db)?.isCounted, true)
  const { id } = closeShift(db, ravi.id, 10000, () => assert.fail())
  assert.deepEqual(unprintedBills(db), ["Ravi's shift summary (F6)"])
  markPrinted(db, id)
  assert.deepEqual(unprintedBills(db), [])
  assert.deepEqual(shiftsToPrint(db).map((r) => r.id), [id], "the latest can be printed again")
})

test("cash moved after a count keeps the manager's name, and its slip is marked once printed", () => {
  const { db, manager, ravi } = setup()
  startShift(db, ravi.id, 50000)
  const by = { staffId: ravi.id, shiftId: openShift(db)?.id ?? "" }
  const moved = moveCash(db, { kind: "out", amountPaise: 10000, reason: "Shop expense" }, by, manager.id)
  assert.deepEqual([moved.staffName, moved.approvedBy, moved.printed], ["Ravi", "Meena", false])
  markPrinted(db, moved.id)
  assert.equal(shiftReport(db, by.shiftId)?.movements[0].printed, true)
})

test("a cash slip that never printed is brought up, and can be printed, until it has", () => {
  const { db, ravi } = setup()
  startShift(db, ravi.id, 50000)
  assert.deepEqual(slipsToPrint(db), [])
  const by = { staffId: ravi.id, shiftId: openShift(db)?.id ?? "" }
  const [first, second] = [25000, 30050].map((amountPaise) => moveCash(db, { kind: "out", amountPaise, reason: "Paid a supplier" }, by))
  markPrinted(db, second.id)
  assert.deepEqual([unprintedBills(db), slipsToPrint(db).map((s) => s.id)], [["cash slip for ₹250.00 (F6, then F10)"], [first.id]])
  markPrinted(db, first.id)
  assert.deepEqual([unprintedBills(db), slipsToPrint(db).map((s) => [s.id, s.printed])], [[], [[second.id, true]]])
})
