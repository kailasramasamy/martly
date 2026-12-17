import { parseDay } from "./billSearch"
import type { ByMethod, MoneyTotals } from "./cash"

/** Whole days by the shop's calendar, both included, as "2026-12-16" */
export interface Days {
  from: string
  to: string
}

export interface PersonSales {
  /** Null for bills from before there were logins */
  name: string | null
  billCount: number
  /** Of them, with the customer's phone: whether they ask */
  phoneBills: number
  soldPaise: number
  /** On the returns and cancelled bills they made, whoever sold the items */
  givenBackPaise: number
}

export interface HourSales {
  /** 0 to 23 */
  hour: number
  billCount: number
  paise: number
}

export interface ItemSold {
  productId: string
  name: string
  byWeight: boolean
  /** Pieces, or grams */
  qty: number
  paise: number
}

/** What this counter sold. A return counts on the day it was made, whichever day sold the item. */
export interface SalesReport extends MoneyTotals {
  days: Days
  madeAt: string
  people: PersonSales[]
  /** Bills that weren't cancelled, by the hour they were made */
  hours: HourSales[]
  /** Less what came back, best first */
  topByAmount: ItemSold[]
  topByQty: ItemSold[]
}

export const TOP_ITEMS = 10

const pad = (n: number) => String(n).padStart(2, "0")
const toDay = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

/** Midnight at the start of the day; null when it isn't a day */
export function dayStart(day: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day)
  if (!match) return null
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  return toDay(date) === day ? date : null
}

const daysBefore = (today: Date, n: number) => toDay(new Date(today.getFullYear(), today.getMonth(), today.getDate() - n))

/** The periods to choose from; weeks start on Monday */
export const PERIODS: { label: string; days: (today: Date) => Days }[] = [
  { label: "Today", days: (today) => ({ from: toDay(today), to: toDay(today) }) },
  { label: "Yesterday", days: (today) => ({ from: daysBefore(today, 1), to: daysBefore(today, 1) }) },
  { label: "This week", days: (today) => ({ from: daysBefore(today, (today.getDay() + 6) % 7), to: toDay(today) }) },
  { label: "This month", days: (today) => ({ from: toDay(new Date(today.getFullYear(), today.getMonth(), 1)), to: toDay(today) }) },
]

/**
 * Days typed as "1/12" and "15/12"; only the first one means that day alone. A first day without a year is the latest
 * one that has come; a last day without one is the next after it, up to today. The text is what's wrong with them.
 */
export function parseDays(fromText: string, toText: string, today = new Date()): Days | string {
  const from = parseDay(fromText, today)
  const inYear = (year: number) => parseDay(toText, new Date(year, 11, 31))
  if (!from || (toText.trim() && !inYear(from.getFullYear()))) return "Enter dates like 1/12 or 1/12/2026"
  if (from > today) return "The first day hasn't come yet"
  let to = toText.trim() ? inYear(from.getFullYear()) : from
  // "25/12" to "10/1" runs into this year, but "15/12" to "1/12" is a mistake
  if (to && to < from && from.getFullYear() < today.getFullYear()) to = inYear(from.getFullYear() + 1)
  if (!to || to < from) return "The last day is before the first one"
  return { from: toDay(from), to: toDay(to > today ? today : to) }
}

/** "16 Dec 2026", or "14 Dec 2026 to 16 Dec 2026" */
export function daysText({ from, to }: Days): string {
  const text = (day: string) => dayStart(day)?.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) ?? day
  return from === to ? text(from) : `${text(from)} to ${text(to)}`
}

export const methodTotal = (amounts: ByMethod): number => amounts.cash + amounts.upi + amounts.card

/** Everything sold, money and points */
export const salesPaise = (report: MoneyTotals): number => methodTotal(report.sales) + report.points.paid

export const netPaise = (report: MoneyTotals): number => salesPaise(report) - methodTotal(report.refunds) - report.points.back

/** Of the bills made then that weren't cancelled, then or later; null when there are none */
export function averageBillPaise({ hours }: Pick<SalesReport, "hours">): number | null {
  const bills = hours.reduce((sum, h) => sum + h.billCount, 0)
  return bills > 0 ? Math.round(hours.reduce((sum, h) => sum + h.paise, 0) / bills) : null
}

export const billsText = (count: number): string => `${count} ${count === 1 ? "bill" : "bills"}`

/** "9 am to 10 am" */
export function hourText(hour: number): string {
  const name = (h: number) => `${h % 12 || 12} ${h % 24 < 12 ? "am" : "pm"}`
  return `${name(hour)} to ${name(hour + 1)}`
}
