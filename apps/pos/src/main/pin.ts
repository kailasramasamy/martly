import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto"
import type { Db } from "./db"

const KEY = "manager_pin"
const TRIES_KEY = "manager_pin_tries"
const MAX_TRIES = 5
const WAIT_MS = 60_000
const LONGEST_WAIT_MS = 3_600_000

export class PinError extends Error {}

/** lockouts: how many times in a row it locked since the last right PIN */
interface Tries {
  wrong: number
  lockouts: number
  waitUntil: number
}

const hash = (pin: string, salt: string) => scryptSync(pin, salt, 32).toString("hex")

/**
 * The manager PIN that refunds need. Only its hash is stored, and it is checked here in the main process.
 * After five wrong tries it waits a minute, then twice as long each time, up to an hour. The tries are stored
 * too, so closing the POS doesn't clear them.
 */
export function managerPin(db: Db, now: () => number = Date.now) {
  const read = (key: string) => (db.prepare("SELECT value FROM settings WHERE key = ?").get(key) as { value: string } | undefined)?.value
  const write = (key: string, value: string) =>
    db.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, value)
  const saveTries = (tries: Tries) => write(TRIES_KEY, JSON.stringify(tries))

  const refuseWhileLocked = (tries: Tries): void => {
    // the clock was set back (a counter PC's battery can die): never wait longer than the longest wait from now
    if (tries.waitUntil - now() > LONGEST_WAIT_MS) saveTries({ ...tries, waitUntil: now() + LONGEST_WAIT_MS })
    const seconds = Math.ceil(Math.min(tries.waitUntil - now(), LONGEST_WAIT_MS) / 1000)
    if (seconds <= 0) return
    throw new PinError(`Too many wrong PINs. Try again in ${seconds > 90 ? `${Math.ceil(seconds / 60)} minutes` : `${seconds} seconds`}`)
  }
  const check = (pin: string): void => {
    const stored = read(KEY)
    if (!stored) throw new PinError("Set a manager PIN in Settings (F11) first")
    const tries: Tries = JSON.parse(read(TRIES_KEY) ?? '{"wrong":0,"lockouts":0,"waitUntil":0}')
    refuseWhileLocked(tries)
    const [salt, expected] = stored.split(":")
    if (timingSafeEqual(Buffer.from(hash(pin, salt)), Buffer.from(expected))) {
      if (tries.wrong > 0 || tries.lockouts > 0) saveTries({ wrong: 0, lockouts: 0, waitUntil: 0 })
      return
    }
    const locks = tries.wrong + 1 >= MAX_TRIES
    if (locks) saveTries({ wrong: 0, lockouts: tries.lockouts + 1, waitUntil: now() + Math.min(WAIT_MS * 2 ** tries.lockouts, LONGEST_WAIT_MS) })
    else saveTries({ ...tries, wrong: tries.wrong + 1 })
    throw new PinError("Wrong PIN")
  }
  /** The first PIN needs no other; changing it needs the current one. */
  const set = (next: string, current: string): void => {
    if (!/^\d{4,8}$/.test(next)) throw new PinError("The PIN must be 4 to 8 digits")
    if (read(KEY)) check(current)
    const salt = randomBytes(16).toString("hex")
    write(KEY, `${salt}:${hash(next, salt)}`)
  }
  return { isSet: () => read(KEY) !== undefined, check, set }
}
