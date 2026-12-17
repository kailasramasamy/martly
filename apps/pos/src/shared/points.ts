import type { StoreInfo } from "./types"

/**
 * Loyalty points, kept on this counter until Martly sync, which then keeps each customer's balance per business
 * (never mixed with other shops). 1 point is ₹1. Rules match Martly's: points per ₹100 paid, at least some points to
 * spend, and at most a share of the bill.
 */
export interface PointsRules {
  on: boolean
  perHundred: number
  minSpend: number
  maxPct: number
}

/** On a bill with a customer: spent, earned on the money paid, and the balance after it */
export interface BillPoints {
  spent: number
  earned: number
  balance: number
}

export const POINT_PAISE = 100

export const pointsRules = (store: StoreInfo): PointsRules =>
  ({ on: store.pointsOn, perHundred: store.pointsPerHundred, minSpend: store.pointsMinSpend, maxPct: store.pointsMaxPct })

/** Whole ₹100s paid in money, not in points, times the rate */
export const earnedOn = (moneyPaise: number, perHundred: number): number => Math.floor(Math.max(0, moneyPaise) / 10_000) * perHundred

/** The most points this bill can take: the balance, and the share of the bill the rules allow */
export const mostPoints = (balance: number, payablePaise: number, rules: PointsRules): number =>
  Math.max(0, Math.min(balance, Math.floor((payablePaise * rules.maxPct) / 100 / POINT_PAISE)))

/** Why these points can't be spent on the bill, or null */
export function spendProblem(points: number, balance: number, payablePaise: number, rules: PointsRules): string | null {
  if (!Number.isInteger(points) || points < 0) return "Points are whole numbers"
  if (points === 0) return null
  if (!rules.on) return "Points are turned off in Settings"
  if (points > balance) return `The customer has ${balance} points`
  if (points < rules.minSpend) return `At least ${rules.minSpend} points at a time`
  const most = mostPoints(balance, payablePaise, rules)
  if (points > most) return `At most ${most} points on this bill (${rules.maxPct}% of it)`
  return null
}

interface PaidBill {
  totals: { payablePaise: number }
  points: BillPoints | null
  refunds: { pointsBack: number; undo: unknown }[]
}

/** Points given back on a return or cancel: the share paid in points, never more than is left of them */
export function pointsBack(bill: PaidBill, refundPaise: number, kind: "return" | "cancel"): number {
  const spent = bill.points?.spent ?? 0
  if (spent === 0 || bill.totals.payablePaise === 0) return 0
  const left = spent - bill.refunds.filter((r) => !r.undo).reduce((sum, r) => sum + r.pointsBack, 0)
  const share = kind === "cancel" ? left : Math.round((refundPaise * spent) / bill.totals.payablePaise)
  return Math.max(0, Math.min(left, share, Math.floor(refundPaise / POINT_PAISE)))
}

/** The money in a refund, without the points given back */
export const moneyBack = (refund: { totals: { payablePaise: number }; pointsBack: number }): number => refund.totals.payablePaise - refund.pointsBack * POINT_PAISE
