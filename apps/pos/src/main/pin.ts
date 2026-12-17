import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto"
import type { Db } from "./db"

const MAX_TRIES = 5
const WAIT_MS = 60_000
const LONGEST_WAIT_MS = 3_600_000

export class PinError extends Error {}

const digest = (pin: string, salt: string) => scryptSync(pin, salt, 32).toString("hex")

/** Only this is stored, never the PIN. */
export function hashPin(pin: string): string {
  const salt = randomBytes(16).toString("hex")
  return `${salt}:${digest(pin, salt)}`
}

export function pinMatches(pin: string, stored: string): boolean {
  const [salt, expected] = stored.split(":")
  return timingSafeEqual(Buffer.from(digest(pin, salt)), Buffer.from(expected))
}

/** lockouts: how many times in a row it locked since the last right PIN */
interface Tries {
  wrong: number
  lockouts: number
  waitUntil: number
}

const NO_TRIES: Tries = { wrong: 0, lockouts: 0, waitUntil: 0 }

/**
 * Checks a PIN with `matches`, which returns what it opens or null. After five wrong tries it waits a minute, then
 * twice as long each time, up to an hour. The tries are stored, so closing the POS doesn't clear them.
 */
export function tryPin<T>(db: Db, lockName: string, now: number, matches: () => T | null, what = "PIN"): T {
  const key = `pin_tries:${lockName}`
  const row = db.prepare("SELECT value FROM settings WHERE key = ?").get(key) as { value: string } | undefined
  const tries = row ? (JSON.parse(row.value) as Tries) : NO_TRIES
  const save = (next: Tries) =>
    db.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, JSON.stringify(next))

  // the clock was set back (a counter PC's battery can die): never wait longer than the longest wait from now
  if (tries.waitUntil - now > LONGEST_WAIT_MS) save({ ...tries, waitUntil: now + LONGEST_WAIT_MS })
  const seconds = Math.ceil(Math.min(tries.waitUntil - now, LONGEST_WAIT_MS) / 1000)
  if (seconds > 0) throw new PinError(`Too many wrong ${what}s. Try again in ${seconds > 90 ? `${Math.ceil(seconds / 60)} minutes` : `${seconds} seconds`}`)

  const opened = matches()
  if (opened !== null) {
    if (row) save(NO_TRIES)
    return opened
  }
  if (tries.wrong + 1 < MAX_TRIES) save({ ...tries, wrong: tries.wrong + 1 })
  else save({ wrong: 0, lockouts: tries.lockouts + 1, waitUntil: now + Math.min(WAIT_MS * 2 ** tries.lockouts, LONGEST_WAIT_MS) })
  throw new PinError(`Wrong ${what}`)
}
