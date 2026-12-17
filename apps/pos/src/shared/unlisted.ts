import type { CartLine, Product } from "./types"

/** A scan that found no item. It stays with the bill, in red, until it is billed or removed. */
export interface MissedScan {
  barcode: string
  qty: number
}

/** The GST rates a cashier can choose from; the first choice is DEFAULT_RATE */
export const GST_RATES = [0, 5, 18, 40]
export const DEFAULT_RATE = 5
export const DEFAULT_NAME = "Other item"
export const MAX_NAME = 60
/** A higher price for one piece needs a manager's PIN */
export const PRICE_LIMIT_PAISE = 100_000

/** An item that isn't in the list, as the cashier typed it. The price is for one piece, with GST. */
export interface UnlistedInput {
  barcode: string
  name: string
  pricePaise: number
  gstRate: number
}

/** Billed items that Martly doesn't have yet, for someone to add there */
export interface UnlistedItem {
  barcode: string
  name: string
  lowPaise: number
  highPaise: number
  /** Less what came back */
  qty: number
  lastSoldAt: string
}

const PREFIX = "unlisted-"
export const unlistedId = (unique: string) => PREFIX + unique
export const isUnlisted = (product: Pick<Product, "id">) => product.id.startsWith(PREFIX)

export const needsApproval = (pricePaise: number) => pricePaise > PRICE_LIMIT_PAISE

/** Why it can't be billed, or null */
export function unlistedProblem({ barcode, pricePaise, gstRate }: UnlistedInput): string | null {
  if (!barcode.trim()) return "The barcode is missing"
  if (!Number.isSafeInteger(pricePaise) || pricePaise <= 0) return "Enter the price"
  return GST_RATES.includes(gstRate) ? null : "Choose the GST rate"
}

/** Its price was typed for this bill already, so another scan of it is one more of the same */
export const billedAlready = (lines: CartLine[], barcode: string): Product | undefined =>
  lines.find((l) => isUnlisted(l.product) && l.product.barcode === barcode)?.product

export function addMissed(missed: MissedScan[], barcode: string, qty: number): MissedScan[] {
  if (!missed.some((m) => m.barcode === barcode)) return [...missed, { barcode, qty }]
  return missed.map((m) => (m.barcode === barcode ? { ...m, qty: m.qty + qty } : m))
}

/** Zero or less removes it. */
export const setMissedQty = (missed: MissedScan[], barcode: string, qty: number): MissedScan[] =>
  missed.map((m) => (m.barcode === barcode ? { ...m, qty } : m)).filter((m) => m.qty > 0)

/** "2 items not billed" */
export function missedText(missed: MissedScan[]): string {
  const count = missed.reduce((sum, m) => sum + m.qty, 0)
  return `${count} ${count === 1 ? "item" : "items"} not billed`
}
