import { randomInt } from "node:crypto"
import type { Db } from "./db"
import { hashPin, PinError, pinMatches, tryPin } from "./pin"
import { changeStaff, clearTries, listStaff } from "./staff"

const KEY = "recovery_code"
const LOCK = "recovery"
const GROUPS = 3

interface Stored {
  hash: string
  at: string
}

const stored = (db: Db): Stored | null => {
  const value = db.prepare("SELECT value FROM settings WHERE key = ?").pluck().get(KEY) as string | undefined
  return value ? (JSON.parse(value) as Stored) : null
}

/** When the code on paper was made, or null when this counter has none yet */
export const recoveryCodeMadeAt = (db: Db): string | null => stored(db)?.at ?? null

/**
 * A new 12-digit code for the paper kept in the shop's safe; the one before stops working. Only its hash is kept,
 * like a PIN's, so this is the only time it can be read.
 */
export function newRecoveryCode(db: Db, now = new Date()): string {
  const code = Array.from({ length: GROUPS }, () => String(randomInt(10_000)).padStart(4, "0")).join("")
  const value = JSON.stringify({ hash: hashPin(code), at: now.toISOString() } satisfies Stored)
  db.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(KEY, value)
  clearTries(db, LOCK)
  return code
}

/** A manager who forgot their PIN chooses a new one with the code; it works once, and the new code is returned to print */
export function recoverPin(db: Db, code: string, managerId: string, pin: string, now = Date.now()): string {
  const saved = stored(db)
  if (!saved) throw new PinError("This counter has no recovery code")
  const manager = listStaff(db).find((p) => p.id === managerId && p.role === "manager" && p.active)
  if (!manager) throw new PinError("Choose a manager")
  tryPin(db, LOCK, now, () => (pinMatches(code.replace(/\D/g, ""), saved.hash) ? true : null), "recovery code")
  return db.transaction(() => {
    changeStaff(db, manager.id, { role: "manager", active: true, pin })
    return newRecoveryCode(db)
  })()
}
