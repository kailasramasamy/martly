import { formatRupees } from "./billing"
import { countsText, differenceText, movementTotal, type ByMethod, type CashMovement, type ShiftReport } from "./cash"
import { EscPosBuilder } from "./escpos/encoder"
import { METHOD_LABEL, type PaymentMethod } from "./payments"
import { pairLines, shopHeader, twoColumns, wrapWords, type Layout, type Rasterize } from "./receipt"
import type { PrinterConfig, StoreInfo } from "./types"

const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { dateStyle: "short", timeStyle: "short" })
const METHODS = Object.keys(METHOD_LABEL) as PaymentMethod[]

const startLayout = (printer: PrinterConfig, rasterize: Rasterize | null): Layout => ({ esc: new EscPosBuilder(), width: printer.charsPerLine, printer, rasterize })
const signature = ({ esc, width }: Layout, who: string) => esc.feed(2).line(`${who}'s signature: `.padEnd(width, "_"))

/** The summary of a closed shift: what was sold, what moved, and the cash counted against what should be there. */
export function buildShiftSlip(report: ShiftReport, store: StoreInfo, printer: PrinterConfig, rasterize: Rasterize | null): Uint8Array {
  const layout = startLayout(printer, rasterize)
  const { esc } = layout
  shopHeader(layout, store, "SHIFT SUMMARY", report.printed ? ["DUPLICATE"] : [])
  pairLines(layout, `Counter: ${store.counterCode}`, `Cashier: ${report.staffName}`)
  esc.line(`From: ${when(report.openedAt)}`)
  if (report.closedAt) esc.line(`To:   ${when(report.closedAt)}`)
  methods(layout, `Sales (${report.billCount} bills)`, report.sales)
  if (report.billCount > 0) layout.esc.line(`  With customer's phone: ${report.phoneBills}`)
  if (report.points.paid > 0) layout.esc.line(twoColumns("  Paid with points", formatRupees(report.points.paid), layout.width))
  methods(layout, "Given back (returns, cancelled)", report.refunds)
  if (report.points.back > 0) layout.esc.line(twoColumns("  Points given back", formatRupees(report.points.back), layout.width))
  counted(layout, "Returns", report.returns)
  counted(layout, "Returns undone", report.undone)
  counted(layout, "Bills cancelled", report.cancelled)
  // taken off before payment: never money, but worth a look when the drawer is short
  counted(layout, "Items taken off", { count: report.changes.takenOff, paise: report.changes.takenOffPaise })
  counted(layout, "Bills cleared", { count: report.changes.cleared, paise: report.changes.clearedPaise })
  drawer(layout, report)
  if (report.closedBy && report.closedBy !== report.staffName) esc.line(`Counted by: ${report.closedBy}`)
  if (report.approvedBy) esc.line(`Accepted by manager: ${report.approvedBy}`)
  signature(layout, "Cashier")
  return esc.feed(3).cut().build()
}

function heading({ esc, width }: Layout, title: string): void {
  esc.line("-".repeat(width)).bold(true).line(title).bold(false)
}

function methods(layout: Layout, title: string, amounts: ByMethod): void {
  heading(layout, title)
  for (const m of METHODS) layout.esc.line(twoColumns(`  ${METHOD_LABEL[m]}`, formatRupees(amounts[m]), layout.width))
  layout.esc.line(twoColumns("  Total", formatRupees(METHODS.reduce((sum, m) => sum + amounts[m], 0)), layout.width))
}

function counted({ esc, width }: Layout, label: string, { count, paise }: { count: number; paise: number }): void {
  if (count > 0) esc.line(twoColumns(`${label}: ${count}`, formatRupees(paise), width))
}

function drawer(layout: Layout, report: ShiftReport): void {
  const { esc, width } = layout
  const row = (label: string, paise: number) => esc.line(twoColumns(label, formatRupees(paise), width))
  heading(layout, "Cash drawer")
  row("  Opening cash", report.openingPaise)
  row("  Cash sales", report.sales.cash)
  row("  Cash given back", -report.refunds.cash)
  row("  Put in", movementTotal(report.movements, "in"))
  row("  Taken out", -movementTotal(report.movements, "out"))
  for (const m of report.movements) {
    const sign = m.kind === "in" ? "+" : "-"
    wrapWords(`${sign}${formatRupees(m.amountPaise)} ${m.reason} (${m.staffName}${m.approvedBy ? `, after counting, approved by ${m.approvedBy}` : ""})`, width - 4).forEach((text) => esc.line(`    ${text}`))
  }
  if (report.drawerOpenings > 0) esc.line(`  Opened without a sale: ${report.drawerOpenings}`)
  if (report.changes.noSale > 0) esc.line(`    No sale, with a reason: ${report.changes.noSale}`)
  esc.bold(true)
  row("Should be there", report.expectedPaise)
  if (report.countedPaise !== null) {
    row("Counted", report.countedPaise)
    esc.line(twoColumns("Difference", differenceText(report.countedPaise - report.expectedPaise).replace("₹", ""), width))
  }
  esc.bold(false)
  if (report.counts.length > 1) wrapWords(`Counted ${report.counts.length} times: ${countsText(report.counts).replaceAll("₹", "")}`, width).forEach((text) => esc.line(text))
}

/** Paper for cash put in or taken out, to keep in the drawer in its place. */
export function buildMovementSlip(movement: CashMovement, store: StoreInfo, printer: PrinterConfig, rasterize: Rasterize | null): Uint8Array {
  const layout = startLayout(printer, rasterize)
  const { esc, width } = layout
  shopHeader(layout, store, movement.kind === "in" ? "CASH PUT IN" : "CASH TAKEN OUT", movement.printed ? ["DUPLICATE"] : [])
  pairLines(layout, `Counter: ${store.counterCode}`, when(movement.createdAt))
  esc.line(`By: ${movement.staffName}`).line(`Reason: ${movement.reason}`)
  if (movement.approvedBy) esc.line(`Approved by: ${movement.approvedBy}`)
  esc.bold(true).large(true).line(twoColumns("AMOUNT", formatRupees(movement.amountPaise), Math.floor(width / 2))).large(false).bold(false)
  signature(layout, movement.kind === "in" ? "Cashier" : "Receiver")
  return esc.feed(3).cut().build()
}
