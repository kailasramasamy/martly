import { formatRupees, lineTotals } from "../../shared/billing"
import type { CartLine } from "../../shared/types"
import { ZoomableThumb } from "./ZoomableThumb"

interface Props {
  lines: CartLine[]
  onChangeQty: (productId: string, delta: number) => void
}

export function CartTable({ lines, onChangeQty }: Props) {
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
            <CartRow key={line.product.id} index={i + 1} line={line} onChangeQty={onChangeQty} />
          ))}
        </tbody>
      </table>
    </div>
  )
}

function CartRow({ index, line, onChangeQty }: { index: number; line: CartLine } & Pick<Props, "onChangeQty">) {
  const { product, qty } = line
  const stepButton = "h-9 w-9 rounded-lg bg-slate-100 text-lg font-semibold hover:bg-slate-200 active:bg-slate-300"
  return (
    <tr className="border-b border-slate-100">
      <td className="px-4 py-3 text-slate-400">{index}</td>
      <td className="px-4 py-3">
        <div className="flex items-center gap-3">
          <ZoomableThumb product={product} size={40} />
          <div className="min-w-0">
            <div className="font-medium">{product.name}</div>
            {product.nameTa && <div className="text-sm text-slate-500">{product.nameTa}</div>}
          </div>
        </div>
      </td>
      <td className="px-4 py-3 text-right tabular-nums">{formatRupees(product.pricePaise)}</td>
      <td className="px-4 py-3">
        <div className="flex items-center justify-center gap-3">
          <button className={stepButton} onClick={() => onChangeQty(product.id, -1)} aria-label="Decrease">−</button>
          <span className="w-8 text-center text-lg font-semibold tabular-nums">{qty}</span>
          <button className={stepButton} onClick={() => onChangeQty(product.id, 1)} aria-label="Increase">+</button>
        </div>
      </td>
      <td className="px-4 py-3 text-right font-semibold tabular-nums">{formatRupees(lineTotals(line).amountPaise)}</td>
    </tr>
  )
}
