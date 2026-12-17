import { randomUUID } from "node:crypto"
import { isPin, staffProblem, type Role, type Staff, type StaffChange, type StaffInput } from "../shared/staff"
import type { Db } from "./db"
import { hashPin, PinError, pinMatches, tryPin } from "./pin"

export class StaffError extends Error {}

interface StaffRow {
  id: string
  name: string
  role: Role
  pin: string
  active: number
}

const toStaff = ({ id, name, role, active }: StaffRow): Staff => ({ id, name, role, active: active === 1 })
const rows = (db: Db) => db.prepare("SELECT * FROM staff ORDER BY name COLLATE NOCASE").all() as StaffRow[]
const activeManagers = (db: Db) => rows(db).filter((r) => r.role === "manager" && r.active === 1)

const APPROVAL = "approval"
export const clearTries = (db: Db, lockName: string) => db.prepare("DELETE FROM settings WHERE key = ?").run(`pin_tries:${lockName}`)

export const listStaff = (db: Db): Staff[] => rows(db).map(toStaff)

export function logIn(db: Db, id: string, pin: string, now = Date.now()): Staff {
  const row = rows(db).find((r) => r.id === id && r.active === 1)
  if (!row) throw new StaffError("This person can't log in")
  const staff = toStaff(tryPin(db, id, now, () => (pinMatches(pin, row.pin) ? row : null)))
  // someone guessed wrong until approvals locked: the manager being here ends that
  if (staff.role === "manager") clearTries(db, APPROVAL)
  return staff
}

/** The manager whose PIN this is. They approve at the counter without logging in. */
export function approvingManager(db: Db, pin: string, now = Date.now()): Staff {
  return toStaff(tryPin(db, APPROVAL, now, () => activeManagers(db).find((r) => pinMatches(pin, r.pin)) ?? null))
}

/** A manager approves with the PIN alone, so nobody else may have the same one. Two cashiers may. */
function refuseSharedPin(db: Db, pin: string, role: Role, exceptId?: string): void {
  const others = rows(db).filter((r) => r.id !== exceptId && r.active === 1 && (r.role === "manager" || role === "manager"))
  if (others.some((r) => pinMatches(pin, r.pin))) throw new PinError("This PIN can't be used: choose a different one")
}

const OLD_PIN = "manager_pin"
const oldPin = (db: Db) => db.prepare("SELECT value FROM settings WHERE key = ?").pluck().get(OLD_PIN) as string | undefined

export const hasOldPin = (db: Db): boolean => oldPin(db) !== undefined

/** On a counter that had the one shared PIN, only someone who knows it becomes the first manager. */
export function addFirstManager(db: Db, name: string, pin: string, entered: string, now = Date.now()): Staff {
  if (rows(db).length > 0) throw new StaffError("The first manager is set up already")
  const stored = oldPin(db)
  if (stored) tryPin(db, APPROVAL, now, () => (pinMatches(entered, stored) ? true : null))
  return db.transaction(() => {
    const manager = addStaff(db, { name, pin, role: "manager" })
    db.prepare("DELETE FROM settings WHERE key = ?").run(OLD_PIN)
    return manager
  })()
}

export function addStaff(db: Db, input: StaffInput): Staff {
  const problem = staffProblem(input)
  if (problem) throw new StaffError(problem)
  const name = input.name.trim()
  if (rows(db).some((r) => r.name.toLowerCase() === name.toLowerCase())) throw new StaffError(`${name} is on the list already`)
  refuseSharedPin(db, input.pin, input.role)
  const id = randomUUID()
  db.prepare("INSERT INTO staff (id, name, role, pin, active, created_at) VALUES (?, ?, ?, ?, 1, ?)")
    .run(id, name, input.role, hashPin(input.pin), new Date().toISOString())
  return { id, name, role: input.role, active: true }
}

export function changeStaff(db: Db, id: string, { role, active, pin }: StaffChange): void {
  const row = rows(db).find((r) => r.id === id)
  if (!row) throw new StaffError("This person is not on the list")
  if (pin !== null && !isPin(pin)) throw new PinError("The PIN must be 4 to 8 digits")
  const isManager = role === "manager" && active
  const wasManager = row.role === "manager" && row.active === 1
  if (wasManager && !isManager && activeManagers(db).length === 1) throw new StaffError("There must be at least one manager")
  // their old PIN can't be compared with the others', as only its hash is known
  if (active && (row.active === 0 || (isManager && !wasManager)) && pin === null) throw new PinError("Give them a new PIN as well")
  if (active && pin !== null) refuseSharedPin(db, pin, role, id)
  db.prepare("UPDATE staff SET role = ?, active = ?, pin = ? WHERE id = ?").run(role, active ? 1 : 0, pin === null ? row.pin : hashPin(pin), id)
  // a new PIN is also how someone locked out gets back in
  if (pin !== null) clearTries(db, id)
  if (pin !== null && isManager) clearTries(db, APPROVAL)
}
