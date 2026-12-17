import { formatRupees, lineTotals } from "../../../shared/billing"
import { savedPaise } from "../../../shared/mrp"
import { taxLabel } from "../../../shared/items"
import { METHOD_LABEL, settle } from "../../../shared/payments"
import { POINT_PAISE } from "../../../shared/points"
import { returnedQty, type ApprovalKind, type Refund } from "../../../shared/refunds"
import type { CartLine, SavedBill } from "../../../shared/types"
import { lineText, qtyText } from "../../../shared/weight"
import type { usePanes } from "../../hooks/usePanes"
import { ItemsHeading } from "../ItemsHeading"
import { BillActions } from "./BillActions"
import { RefundList } from "./RefundList"

interface Props {
  bill: SavedBill | null
  ready: boolean
  panes: ReturnType<typeof usePanes>
  onPrint: () => void
  onPrintRefund: (refund: Refund) => void
  onRefund: (kind: ApprovalKind) => void
}

/** One saved bill: items, GST and payments as they were sold. */
export function BillDetails({ bill, ready, panes, onPrint, onPrintRefund, onRefund }: Props) {
  if (!bill) return <div className="flex-1" />
  const { totals, payments } = bill
  const spent = bill.points?.spent ?? 0
  const returned = returnedQty(bill)
  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <div className="flex items-baseline justify-between px-5 py-3">
        <h3 className="text-lg font-semibold">{bill.invoiceNo}</h3>
        <span className="text-slate-500">{new Date(bill.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}{bill.cashier && ` · ${bill.cashier}`}</span>
      </div>
      {(bill.customer ?? bill.buyer) && (
        <p className="px-5 pb-2 text-sm text-slate-600">
          {bill.customer && `Customer: ${[bill.customer.name, bill.customer.phone].filter(Boolean).join(", ")}`}
          {bill.customer && bill.buyer && " · "}
          {bill.buyer && `Business: ${bill.buyer.name}, ${bill.buyer.gstin}`}
        </p>
      )}
      <ItemsHeading count={bill.itemCount} active={panes.itemsActive} onClick={panes.toggle} />
      <div key={bill.id} ref={panes.itemsRef} className="min-h-0 flex-1 overflow-y-auto px-5">
        {bill.refunds.length > 0 && <RefundList bill={bill} onPrint={onPrintRefund} onUndo={() => onRefund("undo")} />}
        <table className="w-full text-left">
          <tbody>{bill.lines.map((line, i) => <LineRow key={i} line={line} returned={bill.cancelled ? 0 : returned[i]} />)}</tbody>
        </table>
      </div>
      <div className="space-y-1 border-t border-slate-200 px-5 py-3 text-slate-600">
        <Row label="Taxable value" paise={totals.taxablePaise} />
        <Row label="CGST + SGST" paise={totals.cgstPaise + totals.sgstPaise} />
        {totals.roundOffPaise !== 0 && <Row label="Round off" paise={totals.roundOffPaise} />}
        <div className="flex justify-between text-xl font-bold text-slate-900">
          <span>Total</span>
          <span className="tabular-nums">₹{formatRupees(totals.payablePaise)}</span>
        </div>
        {savedPaise(bill.lines) > 0 && <Row label="Customer saved" paise={savedPaise(bill.lines)} />}
        {spent > 0 && <Row label={`Paid with ${spent} points`} paise={spent * POINT_PAISE} />}
        {payments.map((p, i) => <Row key={i} label={`Paid ${METHOD_LABEL[p.method]}${p.reference ? ` · ${p.reference}` : ""}`} paise={p.amountPaise} />)}
        {payments.some((p) => p.method === "cash") && <Row label="Change" paise={settle(totals.payablePaise - spent * POINT_PAISE, payments).changePaise} />}
        {bill.points && <p className="flex justify-between text-sm text-slate-500"><span>Points earned: {bill.points.earned}</span><span>Balance then: {bill.points.balance}</span></p>}
        <BillActions bill={bill} ready={ready} onPrint={onPrint} onRefund={onRefund} />
      </div>
    </div>
  )
}

function LineRow({ line, returned }: { line: CartLine; returned: number }) {
  const { product } = line
  return (
    <tr className="border-b border-slate-100 align-top">
      <td className="py-2 pr-3">
        <div className="font-medium">{product.name}</div>
        <div className="text-sm text-slate-400">{taxLabel(product)}{product.mrpPaise !== null && ` · MRP ${formatRupees(product.mrpPaise)}`}{returned > 0 && <b className="text-red-600"> · {qtyText(product, returned)} returned</b>}</div>
      </td>
      <td className="whitespace-nowrap py-2 pr-3 text-right tabular-nums text-slate-500">{lineText(line)}</td>
      <td className="py-2 text-right font-medium tabular-nums">{formatRupees(lineTotals(line).amountPaise)}</td>
    </tr>
  )
}

function Row({ label, paise }: { label: string; paise: number }) {
  return (
    <div className="flex justify-between">
      <span>{label}</span>
      <span className="tabular-nums">₹{formatRupees(paise)}</span>
    </div>
  )
}
