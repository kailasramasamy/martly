import { EscPosBuilder } from "./escpos/encoder"
import { METHOD_LABEL } from "./payments"
import { formatRupees } from "./billing"
import { moneyBack, POINT_PAISE } from "./points"
import { buyerLines, items, pairLines, shopHeader, totals, twoColumns, type Layout, type Rasterize } from "./receipt"
import type { Refund, RefundUndo } from "./refunds"
import type { PrinterConfig, SavedBill, StoreInfo } from "./types"

/** The credit note for returned items, or the slip for a cancelled bill: proof of the money given back. */
export function buildRefundSlip(refund: Refund, bill: SavedBill, store: StoreInfo, printer: PrinterConfig, rasterize: Rasterize | null): Uint8Array {
  return buildSlip({
    title: refund.kind === "return" ? "CREDIT NOTE" : "BILL CANCELLED",
    marks: [...(refund.undo ? ["CANCELLED"] : []), ...(refund.printed ? ["DUPLICATE"] : [])],
    at: refund.createdAt, total: "REFUND", money: `Given back by ${METHOD_LABEL[refund.method]}`, reason: refund.reason, by: refund.by, approvedBy: refund.approvedBy,
  }, refund, bill, { esc: new EscPosBuilder(), width: printer.charsPerLine, printer, rasterize }, store)
}

/** The slip for an undone return: proof that the customer gave the refund back. */
export function buildUndoSlip(refund: Refund, undo: RefundUndo, bill: SavedBill, store: StoreInfo, printer: PrinterConfig, rasterize: Rasterize | null): Uint8Array {
  return buildSlip({
    title: "CREDIT NOTE CANCELLED", marks: undo.printed ? ["DUPLICATE"] : [],
    at: undo.createdAt, total: "TAKEN BACK", money: `Taken back by ${METHOD_LABEL[undo.method]}`, reason: undo.reason, by: undo.by, approvedBy: undo.approvedBy,
  }, refund, bill, { esc: new EscPosBuilder(), width: printer.charsPerLine, printer, rasterize }, store)
}

interface Wording {
  title: string
  marks: string[]
  at: string
  total: string
  money: string
  reason: string
  by: string | null
  approvedBy: string | null
}

function buildSlip(words: Wording, refund: Refund, bill: SavedBill, layout: Layout, store: StoreInfo): Uint8Array {
  const { esc, width } = layout
  const at = new Date(words.at)
  shopHeader(layout, store, words.title, words.marks, true)
  pairLines(layout, refund.number ? `No: ${refund.number}` : "", at.toLocaleDateString("en-IN"))
  esc.line(twoColumns("", at.toLocaleTimeString("en-IN"), width))
  pairLines(layout, `Bill: ${bill.invoiceNo}`, new Date(bill.createdAt).toLocaleDateString("en-IN"))
  if (bill.buyer) buyerLines(layout, bill.buyer, store)
  items(layout, refund.lines.map((l) => ({ ...bill.lines[l.lineNo - 1], qty: l.qty })))
  totals(layout, refund.totals, words.total)
  if (refund.pointsBack > 0) {
    esc.line(twoColumns(`Points: ${refund.pointsBack}`, formatRupees(refund.pointsBack * POINT_PAISE), width))
    esc.line(twoColumns("Money", formatRupees(moneyBack(refund)), width))
  }
  esc.line(words.money).line(`Reason: ${words.reason}`)
  if (words.by) esc.line(`Cashier: ${words.by}`)
  if (words.approvedBy) esc.line(`Approved by: ${words.approvedBy}`)
  esc.feed(2).line("Customer's signature: ".padEnd(width, "_"))
  return esc.feed(3).cut().build()
}
