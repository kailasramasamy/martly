import { test } from "node:test"
import assert from "node:assert/strict"
import { openDatabase } from "./db"
import { counterSession } from "./session"
import { closeShift, countShift, noteDrawerOpened, openShift, shiftReport, startShift } from "./shifts"
import { addStaff } from "./staff"

test("a counter left logged in overnight asks again at 5 a.m., and the old shift is closed first", () => {
  const db = openDatabase(":memory:")
  const ravi = addStaff(db, { name: "Ravi", role: "cashier", pin: "2222" })
  addStaff(db, { name: "Meena", role: "manager", pin: "1111" })
  let now = new Date(2026, 11, 17, 21, 0)
  const session = counterSession(db, () => now)
  session.logInAs(ravi)
  startShift(db, ravi.id, 50000, now)
  now = new Date(2026, 11, 18, 1, 30)
  assert.equal(session.read().staff?.name, "Ravi", "a shop open past midnight carries on")
  assert.equal(session.stamp().staffId, ravi.id)
  session.logInAs(ravi)
  assert.equal(session.read().mustClose, false, "logging in again after midnight is still the same day")
  now = new Date(2026, 11, 18, 5, 1)
  assert.throws(() => session.stamp(), /A new day has started: log in again/)
  assert.equal(session.read().staff, null)
  assert.throws(() => session.stamp(), /Log in first/)
  session.logInAs(ravi)
  assert.equal(session.read().mustClose, true)
  assert.throws(() => session.stamp(), /has to be counted and closed first/)
})

test("the drawer opened without a sale counts in the shift: before it starts, while counting, and not in the next one", () => {
  const db = openDatabase(":memory:")
  const ravi = addStaff(db, { name: "Ravi", role: "cashier", pin: "2222" })
  addStaff(db, { name: "Meena", role: "manager", pin: "1111" })
  noteDrawerOpened(db, ravi.id, "start")
  startShift(db, ravi.id, 50000)
  noteDrawerOpened(db, ravi.id, "count")
  const first = openShift(db)!.id
  assert.equal(shiftReport(db, first)?.drawerOpenings, 2)
  countShift(db, { notes: { 500: 1 }, coinsPaise: 0 }, 100_000_00)
  closeShift(db, ravi.id, 100_000_00, () => "")
  noteDrawerOpened(db, ravi.id, "start")
  startShift(db, ravi.id, 50000)
  assert.equal(shiftReport(db, first)?.drawerOpenings, 2)
  assert.equal(shiftReport(db, openShift(db)!.id)?.drawerOpenings, 1)
})
