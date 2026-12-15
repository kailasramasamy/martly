import type { Product } from "../../shared/types"
import { Thumb } from "./Thumb"

/** A thumbnail that opens the enlarged photo when tapped (Space does the same for the highlighted line). */
export function ZoomableThumb({ product, size, onZoom }: { product: Product; size: number; onZoom: (product: Product) => void }) {
  return (
    <button
      type="button"
      tabIndex={-1}
      onClick={() => onZoom(product)}
      aria-label={`Show photo of ${product.name}`}
      className="shrink-0 cursor-zoom-in rounded-lg"
    >
      <Thumb key={product.id} productId={product.id} size={size} />
    </button>
  )
}
