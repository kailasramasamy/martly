import type { Product } from "../../../shared/types"

/** Marks an item sold by weight wherever items are listed. */
export function WeightTag({ product }: { product: Product }) {
  if (!product.byWeight) return null
  return <span data-weight-tag className="shrink-0 whitespace-nowrap rounded-md bg-sky-100 px-2 py-0.5 text-xs font-semibold text-sky-800">By weight</span>
}
