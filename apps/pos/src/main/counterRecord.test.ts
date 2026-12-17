import { test } from "node:test"
import assert from "node:assert/strict"
import { noSaleReason } from "../shared/counterRecord"
import { counterRecord, noteBillChange, noteNoSale } from "./counterRecord"
import { openDatabase } from "./db"
import { noteDrawerOpened, openShift, shiftReport, startShift } from "./shifts"
import { addStaff } from "./staff"

function setup() {
  const db = openDatabase(":memory:")
  const ravi = addStaff(db, { name: "Ravi", role: "cashier", pin: "2222" })
  const meena = addStaff(db, { name: "Meena", role: "manager", pin: "1111" })
  return { db, ravi, meena }
}

test("the counter record keeps a day from 5 a.m. to 5 a.m., newest first, with each person's totals", () => {
  const { db, ravi, meena } = setup()
  startShift(db, ravi.id, 50000, new Date(2026, 11, 17, 8))
  noteBillChange(db, ravi.id, { kind: "removed", what: "Britannia 50-50", qtyText: "2", amountPaise: 6000 }, new Date(2026, 11, 17, 9))
  noteBillChange(db, ravi.id, { kind: "lowered", what: "Rice 1kg", qtyText: "1", amountPaise: 8000 }, new Date(2026, 11, 17, 10))
  noteBillChange(db, ravi.id, { kind: "cleared", what: "3 items", qtyText: "", amountPaise: 41000 }, new Date(2026, 11, 18, 1))
  noteNoSale(db, ravi.id, "Change for a customer", meena.id, new Date(2026, 11, 17, 11))
  noteBillChange(db, ravi.id, { kind: "removed", what: "Next day", qtyText: "1", amountPaise: 100 }, new Date(2026, 11, 18, 6))
  const day = counterRecord(db, "2026-12-17")
  assert.deepEqual(day.entries.map((e) => e.what), ["3 items", "Change for a customer", "Rice 1kg", "Britannia 50-50"], "1 a.m. is still the 17th; 6 a.m. isn't")
  assert.equal(day.entries[1].approvedBy, "Meena")
  assert.deepEqual(day.totals, [{ staffName: "Ravi", takenOff: 2, takenOffPaise: 14000, cleared: 1, clearedPaise: 41000, noSale: 1 }])
  const changes = shiftReport(db, openShift(db)!.id)!.changes
  assert.deepEqual(changes, { noSale: 1, takenOff: 3, takenOffPaise: 14100, cleared: 1, clearedPaise: 41000 })
})

test("before a shift starts, changes and a no-sale opening go with the next shift; no-sale counts as a drawer opening", () => {
  const { db, ravi, meena } = setup()
  noteNoSale(db, meena.id, "Checking the cash", null)
  noteBillChange(db, ravi.id, { kind: "removed", what: "Soap", qtyText: "1", amountPaise: 3500 })
  noteDrawerOpened(db, ravi.id, "start")
  startShift(db, ravi.id, 50000)
  const report = shiftReport(db, openShift(db)!.id)!
  assert.equal(report.drawerOpenings, 2)
  assert.deepEqual(report.changes, { noSale: 1, takenOff: 1, takenOffPaise: 3500, cleared: 0, clearedPaise: 0 })
})

test("a bill change that can't be right is refused, and a no-sale reason is one from the list or one typed", () => {
  const { db, ravi } = setup()
  assert.throws(() => noteBillChange(db, ravi.id, { kind: "sold" as "removed", what: "x", qtyText: "1", amountPaise: 1 }), /can't be kept/)
  assert.throws(() => noteBillChange(db, ravi.id, { kind: "removed", what: "x", qtyText: "1", amountPaise: -5 }), /can't be kept/)
  assert.throws(() => counterRecord(db, "yesterday"), /Choose a day/)
  assert.equal(noSaleReason("Wrong note given", "ignored"), "Wrong note given")
  assert.equal(noSaleReason("Other reason", "  Gave ₹500 change by mistake "), "Gave ₹500 change by mistake")
  assert.equal(noSaleReason("Other reason", "  "), null)
  assert.equal(noSaleReason("Anything", ""), null)
})
