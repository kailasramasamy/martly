import { formatRupees } from "./billing"

export type PaymentMethod = "cash" | "upi" | "card"

export const METHOD_LABEL: Record<PaymentMethod, string> = { cash: "Cash", upi: "UPI", card: "Card" }

export interface Payment {
  method: PaymentMethod
  amountPaise: number
  /** UPI reference or card approval code / last 4, as the cashier typed it */
  reference?: string
}

export const MAX_REFERENCE = 40
/** More change than this is a typing mistake or a barcode, not notes in hand */
export const MAX_CHANGE_PAISE = 10_000_00

export interface Settlement {
  paidPaise: number
  /** Still to collect; 0 once the bill is covered */
  duePaise: number
  /** Cash handed back: only cash can be more than what's due */
  changePaise: number
}

export function settle(payablePaise: number, payments: Payment[]): Settlement {
  const paidPaise = payments.reduce((sum, p) => sum + p.amountPaise, 0)
  return {
    paidPaise,
    duePaise: Math.max(0, payablePaise - paidPaise),
    changePaise: Math.max(0, paidPaise - payablePaise),
  }
}

/**
 * Why a payment can't be taken towards what's still due, or null when it can. UPI and card are
 * charged exactly, so they can't be more than the due amount; cash can, and the rest is change.
 */
export function paymentProblem(duePaise: number, payment: Payment): string | null {
  const { method, amountPaise, reference = "" } = payment
  if (!Number.isInteger(amountPaise) || amountPaise <= 0) return "Enter an amount"
  if (method !== "cash" && amountPaise > duePaise) return `${METHOD_LABEL[method]} can't be more than ₹${formatRupees(duePaise)} due`
  if (amountPaise - duePaise > MAX_CHANGE_PAISE) return `Cash is over ₹${formatRupees(MAX_CHANGE_PAISE)} more than the bill: check the amount`
  if (reference.length > MAX_REFERENCE) return "Reference is too long"
  return null
}

/** Why these payments don't settle the bill, or null when they do. Checked again when the sale is saved. */
export function settlementProblem(payablePaise: number, payments: Payment[]): string | null {
  let due = payablePaise
  for (const p of payments) {
    if (!(p.method in METHOD_LABEL)) return "Unknown payment method"
    if (due === 0) return "Bill was already paid"
    const problem = paymentProblem(due, p)
    if (problem) return problem
    due = Math.max(0, due - p.amountPaise)
  }
  return due > 0 ? `₹${formatRupees(due)} still due` : null
}

const UPI_ID = /^[A-Za-z0-9._-]{2,256}@[A-Za-z][A-Za-z0-9.-]{1,63}$/

export function isUpiId(text: string): boolean {
  return UPI_ID.test(text)
}

/** NPCI UPI payment link; any UPI app opens it from a QR with the payee and amount filled in. */
export function upiLink(upiId: string, payeeName: string, amountPaise: number): string {
  const params = [["pa", upiId], ["pn", payeeName], ["am", formatRupees(amountPaise)], ["cu", "INR"]]
  return `upi://pay?${params.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&")}`
}
