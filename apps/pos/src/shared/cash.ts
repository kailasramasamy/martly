import type { ShiftChanges } from "./counterRecord"
import { formatRupees } from "./billing"
import type { PaymentMethod } from "./payments"
import type { Staff } from "./staff"

/** Notes counted one by one; coins are counted together as an amount */
export const NOTES = [500, 200, 100, 50, 20, 10] as const

export interface CashCount {
  /** How many of each note, by its value in rupees */
  notes: Record<number, number>
  coinsPaise: number
}

export function countTotal({ notes, coinsPaise }: CashCount): number {
  return NOTES.reduce((sum, note) => sum + note * 100 * (notes[note] ?? 0), coinsPaise)
}

/** More than this in the drawer is a typing mistake or a barcode */
export const MAX_CASH_PAISE = 1_000_000_000 // ₹1 crore

export const isCash = (paise: number): boolean => Number.isInteger(paise) && paise >= 0 && paise <= MAX_CASH_PAISE

export type MovementKind = "in" | "out"

export const MOVEMENT_LABEL: Record<MovementKind, string> = { in: "Put cash in", out: "Take cash out" }

export const MOVEMENT_REASONS: Record<MovementKind, string[]> = {
  in: ["Change from the bank", "Change from another counter", "Other reason"],
  out: ["Taken to the safe or bank", "Paid a supplier", "Shop expense", "Other reason"],
}

export interface MovementInput {
  kind: MovementKind
  amountPaise: number
  reason: string
}

export interface CashMovement extends MovementInput {
  id: string
  createdAt: string
  staffName: string
  /** The manager, when the cash had been counted already */
  approvedBy: string | null
  printed: boolean
}

/** One person's time at the drawer, from counting the opening cash to counting it at the end */
export interface Shift {
  id: string
  staffId: string
  staffName: string
  openedAt: string
  openingPaise: number
  /** The cash was counted, so what should be there is known: moving cash now needs a manager */
  isCounted: boolean
}

export type ByMethod = Record<PaymentMethod, number>

/** Money received and given back, over a shift or some days */
export interface MoneyTotals {
  billCount: number
  /** Of them, the bills with the customer's phone */
  phoneBills: number
  /** Paid with points, and given back as points: not money, so not in sales and refunds by method */
  points: { paid: number; back: number }
  sales: ByMethod
  returns: { count: number; paise: number }
  cancelled: { count: number; paise: number }
  undone: { count: number; paise: number }
  /** Given back for returns and cancelled bills, less what was taken back for undone returns */
  refunds: ByMethod
}

/** Where the drawer was opened without a sale: to put in the opening cash, or to count it */
export type DrawerPlace = "start" | "count"

export interface ShiftReport extends Shift, MoneyTotals {
  /** Null while the shift is open */
  closedAt: string | null
  closedBy: string | null
  /** The manager who accepted a difference over the limit */
  approvedBy: string | null
  countedPaise: number | null
  /** Every total that was counted, in order: more than one means it was counted again */
  counts: number[]
  movements: CashMovement[]
  /** Times the drawer was opened without a sale (F9, and F6 no sale) */
  drawerOpenings: number
  /** What came off bills before they were paid, and the drawer opened with no sale */
  changes: ShiftChanges
  /** What should be in the drawer */
  expectedPaise: number
  printed: boolean
}

export interface CountResult {
  countedPaise: number
  expectedPaise: number
  /** Below zero: short. Above: extra */
  differencePaise: number
  needsManager: boolean
}

export interface Session {
  /** Nobody has been added yet: the first manager is set up */
  isNew: boolean
  /** There was one shared manager PIN before logins: the first manager proves who they are with it */
  hadPin: boolean
  /** When the recovery code on paper was made; null when there is none, so a forgotten PIN has no way back */
  recoveryCodeAt: string | null
  /** Who can log in */
  people: Staff[]
  staff: Staff | null
  /** The open shift on this drawer, whoever's it is */
  shift: Shift | null
  /** The open shift has to be counted and closed before this person can bill */
  mustClose: boolean
}

export const movementTotal = (movements: CashMovement[], kind: MovementKind): number =>
  movements.filter((m) => m.kind === kind).reduce((sum, m) => sum + m.amountPaise, 0)

export function differenceText(paise: number): string {
  if (paise === 0) return "Exact"
  return `₹${formatRupees(Math.abs(paise))} ${paise < 0 ? "short" : "extra"}`
}

export const countsText = (counts: number[]): string => counts.map((paise) => `₹${formatRupees(paise)}`).join(", ")

/** "1250" or "1250.50" in paise; null when it isn't an amount that can be in a drawer */
export function parseCash(text: string): number | null {
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(text.trim())) return null
  const paise = Math.round(Number(text) * 100)
  return isCash(paise) ? paise : null
}
