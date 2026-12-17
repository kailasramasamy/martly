/** Why the drawer was opened without a sale (F6) */
export const NO_SALE_REASONS = ["Change for a customer", "Wrong note given", "Checking the cash", "Other reason"] as const
export const OTHER_REASON = "Other reason"

/** Something taken off a bill before it was paid: worth a look when the drawer is short */
export type BillChangeKind = "removed" | "lowered" | "cleared"

export interface BillChangeInput {
  kind: BillChangeKind
  /** "Britannia 50-50 200g", or "5 items" for a cleared bill */
  what: string
  /** "2", "1.250 kg"; how much came off */
  qtyText: string
  amountPaise: number
}

export type RecordKind = BillChangeKind | "no-sale"

export interface RecordEntry {
  kind: RecordKind
  at: string
  staffName: string
  what: string
  qtyText: string
  amountPaise: number
  /** No sale: the manager whose PIN opened it for a cashier */
  approvedBy: string | null
}

/** One person's day, at the top of the record */
export interface RecordTotals {
  staffName: string
  takenOff: number
  takenOffPaise: number
  cleared: number
  clearedPaise: number
  noSale: number
}

export interface CounterRecord {
  entries: RecordEntry[]
  totals: RecordTotals[]
}

/** What a shift's summary says about them */
export interface ShiftChanges {
  noSale: number
  takenOff: number
  takenOffPaise: number
  cleared: number
  clearedPaise: number
}

export const RECORD_LABEL: Record<RecordKind, string> = {
  removed: "Item taken off",
  lowered: "Fewer of an item",
  cleared: "Bill cleared",
  "no-sale": "Drawer opened, no sale",
}

/** A reason the counter can keep: one from the list, or what was typed for another */
export function noSaleReason(chosen: string, typed: string): string | null {
  if (chosen !== OTHER_REASON) return (NO_SALE_REASONS as readonly string[]).includes(chosen) ? chosen : null
  const text = typed.trim()
  return text === "" ? null : text.slice(0, 60)
}
