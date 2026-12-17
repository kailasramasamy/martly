import { test } from "node:test"
import assert from "node:assert/strict"
import { openDatabase } from "./db"
import { newRecoveryCode, recoverPin, recoveryCodeMadeAt } from "./recovery"
import { addStaff, logIn } from "./staff"

function setup() {
  const db = openDatabase(":memory:")
  const meena = addStaff(db, { name: "Meena", role: "manager", pin: "1111" })
  const ravi = addStaff(db, { name: "Ravi", role: "cashier", pin: "2222" })
  return { db, meena, ravi }
}

test("a manager who forgot their PIN chooses a new one with the recovery code, which then works no more", () => {
  const { db, meena } = setup()
  assert.equal(recoveryCodeMadeAt(db), null)
  assert.throws(() => recoverPin(db, "123412341234", meena.id, "5555"), /no recovery code/)
  const code = newRecoveryCode(db)
  assert.match(code, /^\d{12}$/)
  assert.ok(recoveryCodeMadeAt(db))
  assert.doesNotMatch(JSON.stringify(db.prepare("SELECT value FROM settings").all()), new RegExp(code))
  const next = recoverPin(db, `${code.slice(0, 4)}-${code.slice(4, 8)} ${code.slice(8)}`, meena.id, "5555")
  assert.equal(logIn(db, meena.id, "5555").name, "Meena")
  assert.notEqual(next, code)
  assert.throws(() => recoverPin(db, code, meena.id, "6666"), /Wrong recovery code/, "used once")
})

test("the recovery code is for managers, needs a good PIN, and locks after wrong tries", () => {
  const { db, meena, ravi } = setup()
  const code = newRecoveryCode(db)
  assert.throws(() => recoverPin(db, code, ravi.id, "5555"), /Choose a manager/)
  assert.throws(() => recoverPin(db, code, meena.id, "55"), /4 to 8 digits/)
  assert.throws(() => recoverPin(db, code, meena.id, "2222"), /can't be used/, "a cashier's PIN")
  for (let i = 0; i < 5; i++) assert.throws(() => recoverPin(db, "000000000000", meena.id, "5555", 0), /Wrong recovery code/)
  assert.throws(() => recoverPin(db, code, meena.id, "5555", 0), /Too many wrong recovery codes/)
  assert.equal(typeof recoverPin(db, code, meena.id, "5555", 60_000), "string")
})
