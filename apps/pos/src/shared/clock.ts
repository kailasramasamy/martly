export interface ClockStatus {
  /** Bills can't be saved until the clock is put right */
  problem: string | null
  /** Worth a look, but billing goes on */
  note: string | null
}

/** No bill can be from before the POS existed */
const EARLIEST = new Date(2026, 0, 1)
/** A clock set a little back, e.g. by the internet time, is normal */
const BEHIND_MS = 5 * 60_000
/** A shop shut for a few days is normal; longer, and the date may be wrong */
const AWAY_MS = 3 * 86_400_000

const when = (d: Date) => d.toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" })
const day = (d: Date) => d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })

/**
 * Bill dates and numbers come from the computer's clock: one that went back would date bills before earlier ones,
 * or into the wrong financial year. lastAt: the latest bill, return, cash entry or shift on this counter.
 */
export function clockStatus(now: Date, lastAt: Date | null): ClockStatus {
  if (now < EARLIEST) return { problem: `This computer's date is ${day(now)}. Fix the date and time, then restart the POS.`, note: null }
  if (lastAt && now.getTime() < lastAt.getTime() - BEHIND_MS) {
    return { problem: `This computer's clock (${when(now)}) is earlier than the last bill (${when(lastAt)}). Fix the date and time, then restart the POS.`, note: null }
  }
  if (lastAt && now.getTime() - lastAt.getTime() > AWAY_MS) {
    return { problem: null, note: `Today is ${day(now)}; the last bill was ${day(lastAt)}. If today's date is wrong, fix it before billing.` }
  }
  return { problem: null, note: null }
}
