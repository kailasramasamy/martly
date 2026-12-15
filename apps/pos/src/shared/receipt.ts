import { formatRupees, lineTotals } from "./billing"
import { EscPosBuilder, type MonoBitmap } from "./escpos/encoder"
import type { BillTotals, CartLine, PrinterConfig, StoreInfo } from "./types"

export interface ReceiptData {
  invoiceNo: string
  createdAt: Date
  lines: CartLine[]
  totals: BillTotals
  tenderedPaise: number
}

export interface RasterOptions {
  widthDots: number
  fontPx: number
  align?: "left" | "center"
}

/** Draws text the printer has no font for (Tamil) as a bitmap; null when unavailable. */
export type Rasterize = (text: string, opts: RasterOptions) => MonoBitmap | null

interface Layout {
  esc: EscPosBuilder
  width: number
  printer: PrinterConfig
  rasterize: Rasterize | null
}

export function twoColumns(left: string, right: string, width: number): string {
  const room = Math.max(width - right.length - 1, 0)
  return `${left.slice(0, room).padEnd(width - right.length)}${right}`
}

function rasterLine(layout: Layout, text: string | null, fontPx: number, align: RasterOptions["align"] = "center"): void {
  if (!text || !layout.rasterize) return
  const image = layout.rasterize(text, { widthDots: layout.printer.paperDots, fontPx, align })
  if (image) layout.esc.raster(image)
}

function header(layout: Layout, store: StoreInfo, data: ReceiptData): void {
  const { esc, width } = layout
  esc.init().align("center").bold(true).large(true).line(store.name).large(false).bold(false)
  rasterLine(layout, store.nameTa, 28)
  if (store.address) esc.line(store.address)
  if (store.gstin) esc.line(`GSTIN: ${store.gstin}`)
  esc.bold(true).line("TAX INVOICE").bold(false).align("left")
  esc.line(twoColumns(`Bill: ${data.invoiceNo}`, data.createdAt.toLocaleDateString("en-IN"), width))
  esc.line(twoColumns("", data.createdAt.toLocaleTimeString("en-IN"), width))
  esc.line("-".repeat(width)).line(twoColumns("Item  Qty x Rate", "Amount", width)).line("-".repeat(width))
}

function items(layout: Layout, lines: CartLine[]): void {
  const { esc, width } = layout
  for (const line of lines) {
    esc.line(line.product.name.slice(0, width))
    rasterLine(layout, line.product.nameTa, 22, "left")
    const qtyRate = `  ${line.qty} x ${formatRupees(line.product.pricePaise)}  HSN ${line.product.hsn} ${line.product.gstRate}%`
    esc.line(twoColumns(qtyRate, formatRupees(lineTotals(line).amountPaise), width))
  }
  esc.line("-".repeat(width))
}

function totals(layout: Layout, data: ReceiptData): void {
  const { esc, width } = layout
  const t = data.totals
  const row = (label: string, paise: number) => esc.line(twoColumns(label, formatRupees(paise), width))
  esc.line(twoColumns(`Items: ${t.itemCount}`, "", width))
  row("Taxable value", t.taxablePaise)
  row("CGST", t.cgstPaise)
  row("SGST", t.sgstPaise)
  if (t.roundOffPaise !== 0) row("Round off", t.roundOffPaise)
  esc.bold(true).large(true).line(twoColumns("TOTAL", formatRupees(t.payablePaise), Math.floor(width / 2)))
  esc.large(false).bold(false)
  row("Cash", data.tenderedPaise)
  row("Change", data.tenderedPaise - t.payablePaise)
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
  totals(layout, data)
  layout.esc.align("center").line("Thank you! Visit again")
  rasterLine(layout, "நன்றி! மீண்டும் வருக", 24)
  return layout.esc.feed(3).cut().openDrawer().build()
}
