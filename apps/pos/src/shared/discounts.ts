import type { CartLine } from "./types"
import { amountPaise as amountOf } from "./weight"

/** As typed: a percentage (10 is 10%), or rupees off in paise */
export type Discount = { pct: number } | { paise: number }

/** Paise off a line, worked out for ofQty of it: part of it returned later gives back its share */
export interface LineOff {
  paise: number
  ofQty: number
}

/** "10%", "7.5 %", "15", "₹15.50"; empty is no discount. Null when it can't be read */
export function parseDiscount(text: string): Discount | null {
  const pct = /^\s*(\d{1,3}(?:\.\d{1,2})?)\s*%\s*$/.exec(text)
  if (pct) return Number(pct[1]) <= 100 ? { pct: Number(pct[1]) } : null
  if (text.trim() === "") return { paise: 0 }
  const rupees = /^\s*₹?\s*(\d{1,6}(?:\.\d{1,2})?)\s*$/.exec(text)
  return rupees ? { paise: Math.round(Number(rupees[1]) * 100) } : null
}

/** A discount that came from the screen and can be used: 0–100%, or whole paise not below 0 */
export function isDiscount(d: unknown): d is Discount {
  if (typeof d !== "object" || d === null) return false
  if ("pct" in d) return typeof d.pct === "number" && d.pct >= 0 && d.pct <= 100
  return "paise" in d && Number.isSafeInteger(d.paise) && (d.paise as number) >= 0
}

export const isNoDiscount = (d: Discount | null | undefined): boolean => !d || ("pct" in d ? d.pct === 0 : d.paise === 0)

/** Paise off an amount: never more than the amount */
export const discountOn = (d: Discount, amountPaise: number): number =>
  Math.min(amountPaise, "pct" in d ? Math.round((amountPaise * d.pct) / 100) : d.paise)

export const discountText = (d: Discount): string => ("pct" in d ? `${d.pct}%` : `₹${(d.paise / 100).toFixed(2)}`)

/** One item's own discount set; none takes it away */
export function withDiscount(lines: CartLine[], productId: string, discount: Discount | null): CartLine[] {
  return lines.map((l) => {
    if (l.product.id !== productId) return l
    const rest = { ...l }
    delete rest.discount
    return isNoDiscount(discount) ? rest : { ...rest, discount: discount as Discount }
  })
}

/** Paise off the line as its quantity is now */
export const offPaise = ({ off, qty }: Pick<CartLine, "off" | "qty">): number => (off ? Math.round((off.paise * qty) / off.ofQty) : 0)

/**
 * Each line's paise off: its own discount, then its share of the bill's, in proportion to what is left of it.
 * Shares are rounded down and the paise left over go to the largest line, so they add up to the bill's discount.
 */
export function applyDiscounts(lines: CartLine[], bill: Discount | null): CartLine[] {
  const own = lines.map((l) => (l.discount ? discountOn(l.discount, amountOf(l.product, l.qty)) : 0))
  const left = lines.map((l, i) => amountOf(l.product, l.qty) - own[i])
  const sum = left.reduce((a, b) => a + b, 0)
  const billOff = bill && sum > 0 ? discountOn(bill, sum) : 0
  const share = left.map((a) => (sum > 0 ? Math.floor((billOff * a) / sum) : 0))
  const largest = left.indexOf(Math.max(...left, 0))
  if (largest >= 0) share[largest] += billOff - share.reduce((a, b) => a + b, 0)
  return lines.map((l, i) => {
    const paise = own[i] + share[i]
    const rest = { ...l }
    delete rest.off
    return paise > 0 ? { ...rest, off: { paise, ofQty: l.qty } } : rest
  })
}

/** Over this part of the bill, a cashier needs a manager's PIN */
export function isOverLimit(lines: CartLine[], limitPct: number): boolean {
  const before = lines.reduce((sum, l) => sum + amountOf(l.product, l.qty), 0)
  const off = lines.reduce((sum, l) => sum + offPaise(l), 0)
  return off > Math.floor((before * limitPct) / 100)
}
