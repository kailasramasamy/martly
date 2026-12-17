import type { CartLine, Product } from "../../shared/types"
import { qtyText, rateText } from "../../shared/weight"
import { ZoomableThumb } from "./ZoomableThumb"

/** The item just added, with its photo, so the cashier can check it matches the pack in hand. */
export function LastScanned({ line, onZoom }: { line: CartLine | undefined; onZoom: (product: Product) => void }) {
  if (!line) return null
  const { product, qty } = line
  return (
    <div className="flex items-center gap-4 border-b border-slate-200 bg-brand/5 px-4 py-2">
      <ZoomableThumb product={product} size={48} onZoom={onZoom} />
      <div className="min-w-0 flex-1">
        <div className="truncate font-semibold">{product.name}</div>
        {product.nameTa && <div className="truncate text-sm text-slate-500">{product.nameTa}</div>}
      </div>
      <span className="text-lg tabular-nums text-slate-600">
        ₹{rateText(product)} × {qtyText(product, qty)}
      </span>
    </div>
  )
}
