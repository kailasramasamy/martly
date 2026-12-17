import type { BillTotals, CartLine, LineTotals } from "./types"
import { offPaise } from "./discounts"
import { amountPaise as amountOf, pieces } from "./weight"

/** Splits a GST-inclusive line amount into taxable value and equal CGST/SGST halves. */
export function lineTotals(line: CartLine): LineTotals {
  const amountPaise = amountOf(line.product, line.qty) - offPaise(line)
  const taxablePaise = Math.round((amountPaise * 100) / (100 + (line.product.gstRate ?? 0)))
  const taxPaise = amountPaise - taxablePaise
  const cgstPaise = Math.floor(taxPaise / 2)
  return { amountPaise, taxablePaise, cgstPaise, sgstPaise: taxPaise - cgstPaise }
}

/** Bill totals with the payable amount rounded to the nearest rupee. */
export function billTotals(lines: CartLine[]): BillTotals {
  const totals = lines.map(lineTotals)
  const sum = (pick: (t: LineTotals) => number) => totals.reduce((acc, t) => acc + pick(t), 0)
  const grossPaise = sum((t) => t.amountPaise)
  const payablePaise = Math.round(grossPaise / 100) * 100
  return {
    itemCount: lines.reduce((acc, l) => acc + pieces(l.product, l.qty), 0),
    grossPaise,
    taxablePaise: sum((t) => t.taxablePaise),
    cgstPaise: sum((t) => t.cgstPaise),
    sgstPaise: sum((t) => t.sgstPaise),
    roundOffPaise: payablePaise - grossPaise,
    payablePaise,
    discountPaise: lines.reduce((acc, l) => acc + offPaise(l), 0),
  }
}

/** Adds one unit of a product, merging with an existing line. */
export function addToCart(lines: CartLine[], product: CartLine["product"], qty = 1): CartLine[] {
  const existing = lines.find((l) => l.product.id === product.id)
  if (!existing) return [...lines, { product, qty }]
  return lines.map((l) => (l === existing ? { ...l, qty: l.qty + qty } : l))
}

/** Sets a line's quantity; zero or less removes the line. */
export function setLineQty(lines: CartLine[], productId: string, qty: number): CartLine[] {
  return lines.map((l) => (l.product.id === productId ? { ...l, qty } : l)).filter((l) => l.qty > 0)
}

export function formatRupees(paise: number): string {
  const sign = paise < 0 ? "-" : ""
  return `${sign}${(Math.abs(paise) / 100).toFixed(2)}`
}

/** Indian financial year code for a date, e.g. 2026-12-15 → "2627". */
export function financialYearCode(date: Date): string {
  const startYear = date.getMonth() >= 3 ? date.getFullYear() : date.getFullYear() - 1
  const yy = (y: number) => String(y % 100).padStart(2, "0")
  return `${yy(startYear)}${yy(startYear + 1)}`
}

/** Per-counter GST invoice number: at most 16 characters, e.g. "C1/2627/000123". */
export function invoiceNumber(counterCode: string, date: Date, seq: number): string {
  const invoiceNo = `${counterCode}/${financialYearCode(date)}/${String(seq).padStart(6, "0")}`
  if (invoiceNo.length > 16) throw new RangeError(`Invoice number too long: ${invoiceNo}`)
  return invoiceNo
}
