import { useEffect, useRef } from "react"
import { formatRupees, lineTotals } from "../../shared/billing"
import { taxLabel } from "../../shared/items"
import type { CartLine, Product } from "../../shared/types"
import { ZoomableThumb } from "./ZoomableThumb"

interface Props {
  lines: CartLine[]
  /** Row the keyboard keys act on */
  highlighted: number
  /** Count being typed for the highlighted row (Enter makes it final) */
  pendingQty: number | null
  onChangeQty: (productId: string, delta: number) => void
  onZoom: (product: Product) => void
}

export function CartTable({ lines, highlighted, pendingQty, onChangeQty, onZoom }: Props) {
  if (lines.length === 0) {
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
  const stepButton = "h-9 w-9 rounded-lg bg-slate-100 text-lg font-semibold hover:bg-slate-200 active:bg-slate-300"
  return (
    <tr ref={row} className={`scroll-mt-10 border-b border-slate-100 ${highlighted ? "bg-amber-50 shadow-[inset_4px_0_0_#f59e0b]" : ""}`}>
      <td className="px-4 py-3 text-slate-400">{index}</td>
      <td className="px-4 py-3">
        <div className="flex items-center gap-3">
          <ZoomableThumb product={product} size={40} onZoom={onZoom} />
          <div className="min-w-0">
            <div className="font-medium">{product.name}</div>
            {product.nameTa && <div className="text-sm text-slate-500">{product.nameTa}</div>}
            {product.gstRate === null && <div className="text-sm font-medium text-red-600">{taxLabel(product)}</div>}
          </div>
        </div>
      </td>
      <td className="px-4 py-3 text-right tabular-nums">{formatRupees(product.pricePaise)}</td>
      <td className="px-4 py-3">
        <div className="flex items-center justify-center gap-3">
          <button tabIndex={-1} className={stepButton} onClick={() => onChangeQty(product.id, -1)} aria-label="Decrease">−</button>
          <QtyCell qty={qty} pending={pendingQty} />
          <button tabIndex={-1} className={stepButton} onClick={() => onChangeQty(product.id, 1)} aria-label="Increase">+</button>
        </div>
      </td>
      <td className="px-4 py-3 text-right font-semibold tabular-nums">{formatRupees(lineTotals(line).amountPaise)}</td>
    </tr>
  )
}

/** The quantity, or the count being typed for it shown as an edit field until Enter. */
function QtyCell({ qty, pending }: { qty: number; pending: number | null }) {
  if (pending === null) return <span className="w-8 text-center text-lg font-semibold tabular-nums">{qty}</span>
  return (
    <span className="flex min-w-16 items-baseline justify-center gap-1 rounded-lg border-2 border-amber-500 bg-white px-2 py-1 text-lg font-bold tabular-nums text-amber-800">
      {pending}
      <span className="text-xs font-normal text-amber-600">↵</span>
    </span>
  )
}
