import { mobileOf } from "./customers"

/** The list stops here, except for a day's bills, which are always shown in full */
export const MAX_BILLS = 200

/** What the cashier typed to find an old bill. "any" is an empty box: the latest bills. */
export type BillQuery =
  | { kind: "any" }
  | { kind: "day"; from: Date; to: Date }
  | { kind: "amount"; paise: number }
  /** Plain digits can be the end of a bill number or a whole-rupee amount */
  | { kind: "digits"; digits: string; paise: number }
  | { kind: "billNo"; text: string }
  /** A customer's mobile number: their bills */
  | { kind: "phone"; phone: string }

const DAY = /^(\d{1,2})[/-](\d{1,2})(?:[/-](\d{4}|\d{2}))?$/

/** "15/12", "15/12/26" or "15-12-2026"; a day without a year is the latest one that isn't in the future. */
export function parseDay(text: string, today = new Date()): Date | null {
  const match = DAY.exec(text.trim())
  if (!match) return null
  const [day, month] = [Number(match[1]), Number(match[2])]
  const typedYear = match[3] && (match[3].length === 2 ? 2000 + Number(match[3]) : Number(match[3]))
  let from = new Date(typedYear || today.getFullYear(), month - 1, day)
  if (!typedYear && from > today) from = new Date(today.getFullYear() - 1, month - 1, day)
  // 31/02 would silently become 3 March
  if (from.getDate() !== day || from.getMonth() !== month - 1) return null
  return from
}

export function parseBillQuery(input: string, today = new Date()): BillQuery {
  const text = input.trim()
  if (!text) return { kind: "any" }
  const from = parseDay(text, today)
  if (from) return { kind: "day", from, to: new Date(from.getFullYear(), from.getMonth(), from.getDate() + 1) }
  const phone = mobileOf(text)
  if (phone) return { kind: "phone", phone }
  const amount = /^(₹?)\s*(\d{1,9})(\.\d{1,2})?$/.exec(text)
  if (!amount) return { kind: "billNo", text }
  const paise = Math.round(Number(amount[2] + (amount[3] ?? "")) * 100)
  return amount[1] || amount[3] ? { kind: "amount", paise } : { kind: "digits", digits: amount[2], paise }
}
