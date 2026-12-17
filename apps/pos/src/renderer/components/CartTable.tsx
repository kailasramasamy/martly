import { useEffect, useRef } from "react"
import { formatRupees, lineTotals } from "../../shared/billing"
import { offPaise } from "../../shared/discounts"
import { aboveMrpText, isAboveMrp, showsMrp } from "../../shared/mrp"
import { taxLabel } from "../../shared/items"
import type { CartLine, Product } from "../../shared/types"
import type { MissedScan } from "../../shared/unlisted"
import { rateText } from "../../shared/weight"
import { MissedRow } from "./MissedRow"
import { QtyStepper, WeightCell } from "./QtyStepper"
import { ZoomableThumb } from "./ZoomableThumb"

interface Props {
  lines: CartLine[]
  /** Scans that found no item, below the lines */
  missed: MissedScan[]
  /** Row the keyboard keys act on */
  highlighted: number
  /** Count being typed for the highlighted row (Enter makes it final) */
  pendingQty: number | null
  onChangeQty: (product: Product, delta: number) => void
  onZoom: (product: Product) => void
  onChangeMissed: (barcode: string, delta: number) => void
  onBillMissed: (barcode: string) => void
}

export function CartTable({ lines, missed, highlighted, pendingQty, onChangeQty, onZoom, onChangeMissed, onBillMissed }: Props) {
  if (lines.length + missed.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center text-slate-400">
        <p className="text-2xl font-medium">Scan an item to start the bill</p>
        <p className="mt-2 text-sm">Or type a name, Tamil name, or the last digits of a barcode</p>
      </div>
    )
  }
  return (
    <div className="flex-1 overflow-y-auto">
      <table className="w-full text-left">
        <thead className="sticky top-0 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
          <tr>
            <th className="px-4 py-2 w-10">#</th>
            <th className="px-4 py-2">Item</th>
            <th className="px-4 py-2 text-right">Rate</th>
            <th className="px-4 py-2 text-center w-40">Qty</th>
            <th className="px-4 py-2 text-right">Amount</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((line, i) => (
            <CartRow key={line.product.id} index={i + 1} line={line} highlighted={i === highlighted} pendingQty={i === highlighted ? pendingQty : null} onChangeQty={onChangeQty} onZoom={onZoom} />
          ))}
          {missed.map((m, i) => {
            const isHighlighted = lines.length + i === highlighted
            return <MissedRow key={m.barcode} missed={m} highlighted={isHighlighted} pendingQty={isHighlighted ? pendingQty : null} onChangeQty={onChangeMissed} onBill={onBillMissed} />
          })}
        </tbody>
      </table>
    </div>
  )
}

type RowProps = { index: number; line: CartLine; highlighted: boolean } & Pick<Props, "pendingQty" | "onChangeQty" | "onZoom">

function CartRow({ index, line, highlighted, pendingQty, onChangeQty, onZoom }: RowProps) {
  const { product, qty } = line
  const row = useRef<HTMLTableRowElement>(null)
  useEffect(() => {
    // scroll-mt-10 on the row keeps it clear of the sticky column header
    if (highlighted) row.current?.scrollIntoView({ block: "nearest" })
  }, [highlighted, qty])
  return (
    <tr ref={row} className={`scroll-mt-10 border-b border-slate-100 ${highlighted ? "bg-amber-50 shadow-[inset_4px_0_0_#f59e0b]" : ""}`}>
      <td className="px-4 py-3 text-slate-400">{index}</td>
      <td className="px-4 py-3">
        <div className="flex items-center gap-3">
          <ZoomableThumb product={product} size={40} onZoom={onZoom} />
          <div className="min-w-0">
            <div className="font-medium">{product.name}</div>
            {product.nameTa && <div className="text-sm text-slate-500">{product.nameTa}</div>}
            {showsMrp(product) && <div className="text-sm text-slate-500">MRP ₹{formatRupees(product.mrpPaise ?? 0)}</div>}
            {isAboveMrp(product) && <div className="text-sm font-semibold text-red-600">Can't be billed: {aboveMrpText(product)}</div>}
            {product.gstRate === null && <div className="text-sm font-medium text-red-600">{taxLabel(product)}</div>}
          </div>
        </div>
      </td>
      <td className="px-4 py-3 text-right tabular-nums">{rateText(product)}</td>
      <td className="px-4 py-3">
        {product.byWeight ? <WeightCell grams={qty} pending={pendingQty} onChange={() => onChangeQty(product, 0)} />
          : <QtyStepper qty={qty} pending={pendingQty} onChange={(delta) => onChangeQty(product, delta)} />}
      </td>
      <td className="px-4 py-3 text-right font-semibold tabular-nums">
        {formatRupees(lineTotals(line).amountPaise)}
        {offPaise(line) > 0 && <div className="text-sm font-normal text-emerald-700">−₹{formatRupees(offPaise(line))}{line.discount && "pct" in line.discount && ` (${line.discount.pct}%)`}</div>}
      </td>
    </tr>
  )
}
