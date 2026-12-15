import { formatRupees, lineTotals } from "../../../shared/billing"
import { taxLabel } from "../../../shared/items"
import { METHOD_LABEL, settle } from "../../../shared/payments"
import type { CartLine, SavedBill } from "../../../shared/types"

/** One saved bill: items, GST and payments as they were sold. */
export function BillDetails({ bill, ready, onPrint }: { bill: SavedBill | null; ready: boolean; onPrint: () => void }) {
  if (!bill) return <div className="flex-1" />
  const { totals, payments } = bill
  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <div className="flex items-baseline justify-between px-5 py-3">
        <h3 className="text-lg font-semibold">{bill.invoiceNo}</h3>
        <span className="text-slate-500">{new Date(bill.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</span>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-5">
        <table className="w-full text-left">
          <tbody>{bill.lines.map((line, i) => <LineRow key={i} line={line} />)}</tbody>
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
        {payments.map((p, i) => <Row key={i} label={`Paid ${METHOD_LABEL[p.method]}${p.reference ? ` · ${p.reference}` : ""}`} paise={p.amountPaise} />)}
        {payments.some((p) => p.method === "cash") && <Row label="Change" paise={settle(totals.payablePaise, payments).changePaise} />}
        <button disabled={!ready} onClick={onPrint} className="disabled:bg-slate-300 mt-2 w-full rounded-xl bg-brand py-3 text-lg font-bold text-white hover:bg-brand-dark">
          {!ready ? "Searching…" : bill.printed ? "Print duplicate (F10)" : "Print (F10)"}
        </button>
      </div>
    </div>
  )
}

function LineRow({ line }: { line: CartLine }) {
  const { product, qty } = line
  return (
    <tr className="border-b border-slate-100 align-top">
      <td className="py-2 pr-3">
        <div className="font-medium">{product.name}</div>
        <div className="text-sm text-slate-400">{taxLabel(product)}</div>
      </td>
      <td className="whitespace-nowrap py-2 pr-3 text-right tabular-nums text-slate-500">{qty} × {formatRupees(product.pricePaise)}</td>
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
