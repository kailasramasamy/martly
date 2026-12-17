import { formatRupees, lineTotals } from "./billing"
import { EscPosBuilder, type MonoBitmap } from "./escpos/encoder"
import { METHOD_LABEL, settle, type Payment } from "./payments"
import { offPaise } from "./discounts"
import { maskedPhone, type Customer } from "./customers"
import { POINT_PAISE, type BillPoints } from "./points"
import { stateText, type Buyer } from "./gstin"
import { savedPaise } from "./mrp"
import type { BillTotals, CartLine, PrinterConfig, StoreInfo } from "./types"
import { qtyText } from "./weight"

export interface ReceiptData {
  invoiceNo: string
  createdAt: Date
  lines: CartLine[]
  totals: BillTotals
  payments: Payment[]
  /** Any copy after the first print */
  duplicate?: boolean
  cancelled?: boolean
  cashier?: string | null
  /** A business bill */
  buyer?: Buyer | null
  customer?: Customer | null
  points?: BillPoints | null
}

export interface RasterOptions {
  widthDots: number
  fontPx: number
  align?: "left" | "center"
  /** Wrap onto more lines at full size instead of shrinking to fit one line; text starts this many dots in */
  wrapIndentDots?: number
}

/** Draws text the printer has no font for (Tamil) as a bitmap; null when unavailable. */
export type Rasterize = (text: string, opts: RasterOptions) => MonoBitmap | null

export interface Layout {
  esc: EscPosBuilder
  width: number
  printer: PrinterConfig
  rasterize: Rasterize | null
}

export function twoColumns(left: string, right: string, width: number): string {
  const room = Math.max(width - right.length - 1, 0)
  return `${left.slice(0, room).padEnd(width - right.length)}${right}`
}

/** Splits text into lines of at most `width` characters at spaces; a single over-long word is broken. */
export function wrapWords(text: string, width: number): string[] {
  if (width < 1) throw new RangeError("Receipt is too narrow for item names")
  const lines: string[] = []
  let current = ""
  for (const word of text.trim().split(/\s+/)) {
    if (current && current.length + 1 + word.length <= width) current += ` ${word}`
    else {
      if (current) lines.push(current)
      current = word
      while (current.length > width) {
        lines.push(current.slice(0, width))
        current = current.slice(width)
      }
    }
  }
  if (current) lines.push(current)
  return lines
}

/** Item columns: number cell widths, so qty, rate and amount line up under the header on every line. */
const QTY_COL = 4
const RATE_COL = 9
const AMOUNT_COL = 10
const INDENT = "   "

/** Right-aligned in its column; a number that fills it still gets a space in front, so figures never run together. */
const cell = (text: string, col: number) => (text.length < col ? text.padStart(col) : ` ${text}`)
const numberCells = (qty: string, rate: string, amount: string) => cell(qty, QTY_COL) + cell(rate, RATE_COL) + cell(amount, AMOUNT_COL)

export function itemRow(left: string, qty: string, rate: string, amount: string, width: number): string {
  const numbers = numberCells(qty, rate, amount)
  return left.slice(0, Math.max(width - numbers.length, 0)).padEnd(width - numbers.length) + numbers
}

const DIVIDER_DOTS = 12

/** A dotted rule, 12 dots tall (half a text line), so items stand apart without wasting paper. */
export function dottedDivider(widthDots: number): MonoBitmap {
  const bytesPerRow = Math.ceil(widthDots / 8)
  const data = new Uint8Array(bytesPerRow * DIVIDER_DOTS)
  // one row in the middle: 4 dots on, 4 off
  data.fill(0xf0, bytesPerRow * (DIVIDER_DOTS / 2), bytesPerRow * (DIVIDER_DOTS / 2 + 1))
  return { width: bytesPerRow * 8, height: DIVIDER_DOTS, data }
}

function rasterLine(layout: Layout, text: string | null, fontPx: number, opts: Partial<RasterOptions> = {}): void {
  if (!text || !layout.rasterize) return
  const image = layout.rasterize(text, { widthDots: layout.printer.paperDots, fontPx, align: "center", ...opts })
  if (image) layout.esc.raster(image)
}

/** Left and right on one line, or on two when they don't both fit: a bill number must never lose a digit. */
export function pairLines({ esc, width }: Layout, left: string, right: string): void {
  if (left.length + right.length < width) esc.line(twoColumns(left, right, width))
  else esc.line(left).line(right.padStart(width))
}

/** How to reach the shop and its licences, for papers the customer takes home; empty ones are left out */
function contactLines(store: StoreInfo): string[] {
  const reach = [store.phone && `Ph: ${store.phone}`, store.email].filter(Boolean).join(" | ")
  return [store.address, reach, store.website, store.gstin && `GSTIN: ${store.gstin}`, store.fssai && `FSSAI Lic. No: ${store.fssai}`].filter(Boolean)
}

/** The shop, what this paper is, and marks such as DUPLICATE. forCustomer: with the shop's phone, email and licences */
export function shopHeader(layout: Layout, store: StoreInfo, title: string, marks: string[], forCustomer = false): void {
  const { esc, width } = layout
  esc.init().align("center").bold(true).large(true).line(store.name).large(false).bold(false)
  rasterLine(layout, store.nameTa, 28)
  const details = forCustomer ? contactLines(store) : [store.address, store.gstin && `GSTIN: ${store.gstin}`].filter(Boolean)
  details.flatMap((text) => wrapWords(text, width)).forEach((text) => esc.line(text))
  // a gap, so the shop's details and what this paper is don't run together
  esc.line("").bold(true).line(title)
  marks.forEach((mark) => esc.line(`** ${mark} **`))
  esc.bold(false).align("left")
}

function header(layout: Layout, store: StoreInfo, data: ReceiptData): void {
  const { esc, width } = layout
  shopHeader(layout, store, "TAX INVOICE", [...(data.cancelled ? ["CANCELLED"] : []), ...(data.duplicate ? ["DUPLICATE"] : [])], true)
  pairLines(layout, `Bill: ${data.invoiceNo}`, data.createdAt.toLocaleDateString("en-IN"))
  esc.line(twoColumns(data.cashier ? `Cashier: ${data.cashier}` : "", data.createdAt.toLocaleTimeString("en-IN"), width))
  if (data.customer) wrapWords(`Customer: ${[data.customer.name, maskedPhone(data.customer.phone)].filter(Boolean).join(" ")}`, width).forEach((text) => esc.line(text))
  if (data.buyer) buyerLines(layout, data.buyer, store)
}

/** Who a business bill is for. Goods taken from the counter are supplied in the shop's state, whatever the buyer's */
export function buyerLines({ esc, width }: Layout, buyer: Buyer, store: StoreInfo): void {
  esc.line("-".repeat(width))
  wrapWords(`Bill to: ${buyer.name}`, width).forEach((text) => esc.bold(true).line(text).bold(false))
  if (buyer.address) wrapWords(buyer.address, width).forEach((text) => esc.line(text))
  esc.line(`GSTIN: ${buyer.gstin}`)
  wrapWords(`State: ${stateText(buyer.gstin)}`, width).forEach((text) => esc.line(text))
  if (store.gstin) wrapWords(`Place of supply: ${stateText(store.gstin)}`, width).forEach((text) => esc.line(text))
}

/** The name, with the MRP at the right of its last line when it fits, or on one more */
function nameLines({ name, mrpPaise }: CartLine["product"], width: number): string[] {
  const lines = wrapWords(name, width)
  if (mrpPaise === null) return lines
  const mrp = `MRP ${formatRupees(mrpPaise)}`
  const last = lines[lines.length - 1]
  return last.length + mrp.length < width ? [...lines.slice(0, -1), twoColumns(last, mrp, width)] : [...lines, mrp.padStart(width)]
}

/**
 * Each item: number and English name (wrapped, never cut off) with the MRP after it, the Tamil name wrapped at a readable size,
 * then HSN, GST rate and the number columns. Continuation lines are indented so each item's start stands out.
 */
export function items(layout: Layout, lines: CartLine[]): void {
  const { esc, width, printer } = layout
  esc.line("-".repeat(width)).line(itemRow("#  Item", "Qty", "Rate", "Amount", width)).line("-".repeat(width))
  const divider = dottedDivider(printer.paperDots)
  lines.forEach((line, i) => {
    if (i > 0) esc.raster(divider)
    const { product } = line
    nameLines(product, width - INDENT.length).forEach((text, row) => {
      esc.line((row === 0 ? String(i + 1).padStart(2) + " " : INDENT) + text)
    })
    const indentDots = Math.round((printer.paperDots / width) * INDENT.length)
    rasterLine(layout, product.nameTa, 22, { align: "left", wrapIndentDots: indentDots })
    const taxCode = product.gstRate === null ? `${INDENT}GST not set` : `${INDENT}HSN ${product.hsn.replace(/\s+/g, "") || "-"} ${product.gstRate}%`
    // the amount before its discount, so qty × rate adds up; the discount comes off on the next line
    const numbers = [qtyText(product, line.qty), formatRupees(product.pricePaise), formatRupees(lineTotals(line).amountPaise + offPaise(line))] as const
    const fits = taxCode.length + numberCells(...numbers).length <= width
    if (!fits) esc.line(taxCode)
    esc.line(itemRow(fits ? taxCode : "", ...numbers, width))
    // its own discount and its share of the bill's, as kept with the bill
    if (offPaise(line) > 0) esc.line(twoColumns(`${INDENT}Discount`, `-${formatRupees(offPaise(line))}`, width))
  })
  esc.line("-".repeat(width))
}

export function totals(layout: Layout, t: BillTotals, label: string): void {
  const { esc, width } = layout
  const row = (name: string, paise: number) => esc.line(twoColumns(name, formatRupees(paise), width))
  esc.line(twoColumns(`Items: ${t.itemCount}`, "", width))
  if (t.discountPaise > 0) row("Discount", -t.discountPaise)
  row("Taxable value", t.taxablePaise)
  row("CGST", t.cgstPaise)
  row("SGST", t.sgstPaise)
  if (t.roundOffPaise !== 0) row("Round off", t.roundOffPaise)
  esc.bold(true).large(true).line(twoColumns(label, formatRupees(t.payablePaise), Math.floor(width / 2)))
  esc.large(false).bold(false)
}

/** Each part paid, e.g. "Cash 300.00" and "UPI 4821 208.00"; change only when cash was handed over. */
function payments(layout: Layout, data: ReceiptData): void {
  const { esc, width } = layout
  const spent = data.points?.spent ?? 0
  if (spent > 0) esc.line(twoColumns(`Paid with ${spent} points`, formatRupees(spent * POINT_PAISE), width))
  for (const p of data.payments) {
    const label = p.reference ? `${METHOD_LABEL[p.method]} ${p.reference}` : METHOD_LABEL[p.method]
    esc.line(twoColumns(`Paid ${label}`, formatRupees(p.amountPaise), width))
  }
  const { changePaise } = settle(data.totals.payablePaise - spent * POINT_PAISE, data.payments)
  if (data.payments.some((p) => p.method === "cash")) esc.line(twoColumns("Change", formatRupees(changePaise), width))
  if (data.points) esc.line(twoColumns(`Points earned: ${data.points.earned}`, `Balance: ${data.points.balance}`, width))
}

export function buildReceipt(
  data: ReceiptData,
  store: StoreInfo,
  printer: PrinterConfig,
  rasterize: Rasterize | null,
): Uint8Array {
  const layout: Layout = { esc: new EscPosBuilder(), width: printer.charsPerLine, printer, rasterize }
  header(layout, store, data)
  items(layout, data.lines)
  totals(layout, data.totals, "TOTAL")
  const saved = savedPaise(data.lines)
  if (saved > 0) layout.esc.bold(true).line(twoColumns("You saved", formatRupees(saved), layout.width)).bold(false)
  payments(layout, data)
  footer(layout, store)
  return layout.esc.feed(3).cut().build()
}

/** The shop's own last lines, and its return rule when it wants that printed */
function footer(layout: Layout, store: StoreInfo): void {
  const { esc, width } = layout
  esc.align("center")
  if (store.printReturnRule) wrapWords(`Returns within ${store.returnDays} days with this bill`, width).forEach((text) => esc.line(text))
  if (store.footer) wrapWords(store.footer, width).forEach((text) => esc.line(text))
  rasterLine(layout, store.footerTa, 24)
}

/** The receipt plus a pulse to the cash drawer: only for the first print of a bill paid partly in cash, never a reprint. */
export function withDrawerKick(receipt: Uint8Array): Uint8Array {
  const kick = new EscPosBuilder().openDrawer().build()
  const out = new Uint8Array(receipt.length + kick.length)
  out.set(receipt)
  out.set(kick, receipt.length)
  return out
}
