import { formatRupees } from "./billing"
import { EscPosBuilder } from "./escpos/encoder"
import { METHOD_LABEL, type PaymentMethod } from "./payments"
import { pairLines, shopHeader, twoColumns, wrapWords, type Layout, type Rasterize } from "./receipt"
import { averageBillPaise, billsText, daysText, hourText, salesPaise, netPaise, type ItemSold, type SalesReport } from "./salesReport"
import type { PrinterConfig, StoreInfo } from "./types"
import { qtyText } from "./weight"

const METHODS = Object.keys(METHOD_LABEL) as PaymentMethod[]

/** What this counter sold over some days, for the manager. */
export function buildSalesSlip(report: SalesReport, store: StoreInfo, printer: PrinterConfig, rasterize: Rasterize | null): Uint8Array {
  const layout: Layout = { esc: new EscPosBuilder(), width: printer.charsPerLine, printer, rasterize }
  const { esc } = layout
  shopHeader(layout, store, "SALES SUMMARY", [])
  esc.line(`Counter: ${store.counterCode}`).line(daysText(report.days))
  esc.line(`Printed: ${new Date(report.madeAt).toLocaleString("en-IN", { dateStyle: "short", timeStyle: "short" })}`)
  summary(layout, report)
  const points: [string, number][] = report.points.paid + report.points.back > 0 ? [["Points", report.points.paid - report.points.back]] : []
  section(layout, "Received, less given back", [...METHODS.map((m): [string, number] => [METHOD_LABEL[m], report.sales[m] - report.refunds[m]]), ...points])
  section(layout, "By cashier, less given back", report.people.map((p) => [`${p.name ?? "Before logins"} (${billsText(p.billCount)})`, p.soldPaise - p.givenBackPaise]))
  section(layout, "By hour", report.hours.map((h) => [`${hourText(h.hour)} (${billsText(h.billCount)})`, h.paise]))
  topItems(layout, "Top items by amount", report.topByAmount)
  topItems(layout, "Top items by number sold", report.topByQty)
  return esc.feed(3).cut().build()
}

const heading = ({ esc, width }: Layout, title: string) => esc.line("-".repeat(width)).bold(true).line(title).bold(false)

function section(layout: Layout, title: string, rows: [string, number][]): void {
  if (rows.length === 0) return
  heading(layout, title)
  for (const [label, paise] of rows) layout.esc.line(twoColumns(`  ${label}`, formatRupees(paise), layout.width))
}

function summary(layout: Layout, report: SalesReport): void {
  const { esc, width } = layout
  const average = averageBillPaise(report)
  const row = (label: string, paise: number) => esc.line(twoColumns(label, formatRupees(paise), width))
  esc.line("-".repeat(width))
  row(`Sales (${billsText(report.billCount)})`, salesPaise(report))
  row(`Returns (${report.returns.count})`, -report.returns.paise)
  if (report.undone.count > 0) row(`Returns undone (${report.undone.count})`, report.undone.paise)
  row(`Bills cancelled (${report.cancelled.count})`, -report.cancelled.paise)
  esc.bold(true)
  row("Net sales", netPaise(report))
  esc.bold(false)
  if (average !== null) row("Average bill", average)
}

function topItems(layout: Layout, title: string, items: ItemSold[]): void {
  if (items.length === 0) return
  heading(layout, title)
  items.forEach((item, i) => {
    wrapWords(item.name, layout.width - 3).forEach((text, row) => layout.esc.line((row === 0 ? String(i + 1).padStart(2) : "  ") + ` ${text}`))
    pairLines(layout, `   ${qtyText(item, item.qty)} sold`, formatRupees(item.paise))
  })
}
