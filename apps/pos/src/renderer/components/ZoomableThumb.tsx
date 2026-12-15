import { useState } from "react"
import type { Product } from "../../shared/types"
import { ImageViewer } from "./ImageViewer"
import { Thumb } from "./Thumb"

/** A thumbnail that opens the enlarged photo when tapped. */
export function ZoomableThumb({ product, size }: { product: Product; size: number }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={`Show photo of ${product.name}`} className="shrink-0 cursor-zoom-in rounded-lg">
        <Thumb key={product.id} productId={product.id} size={size} />
      </button>
      {open && <ImageViewer product={product} onClose={() => setOpen(false)} />}
    </>
  )
}
