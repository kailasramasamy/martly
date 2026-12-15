import { useEffect, useState } from "react"
import { formatRupees } from "../../shared/billing"
import { largeImageSrc } from "../../shared/thumbnails"
import type { Product } from "../../shared/types"

/** Enlarged product photo, so the cashier can check it against the pack in hand. Esc or a tap anywhere closes it. */
export function ImageViewer({ product, onClose }: { product: Product; onClose: () => void }) {
  const [missing, setMissing] = useState(false)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose()
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onClose])

  return (
    <div onClick={onClose} className="fixed inset-0 z-30 flex items-center justify-center bg-slate-900/60">
      <div className="w-[520px] rounded-2xl bg-white p-5 shadow-2xl">
        {missing ? (
          <div className="flex h-[400px] items-center justify-center rounded-xl bg-slate-100 text-slate-400">No photo for this product</div>
        ) : (
          <img src={largeImageSrc(product.id)} alt={product.name} onError={() => setMissing(true)} className="h-[400px] w-full rounded-xl object-contain" />
        )}
        <div className="mt-4 flex items-end gap-4">
          <div className="min-w-0 flex-1">
            <div className="text-lg font-semibold">{product.name}</div>
            {product.nameTa && <div className="text-slate-500">{product.nameTa}</div>}
            <div className="mt-1 font-mono text-sm text-slate-400">{product.barcode ?? "No barcode"}</div>
          </div>
          <div className="text-2xl font-bold tabular-nums">₹{formatRupees(product.pricePaise)}</div>
        </div>
        <p className="mt-3 text-center text-xs text-slate-400">Tap anywhere or press Esc to close</p>
      </div>
    </div>
  )
}
