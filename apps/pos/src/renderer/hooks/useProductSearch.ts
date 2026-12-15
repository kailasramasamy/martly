import { useEffect, useState } from "react"
import type { Product } from "../../shared/types"
import { pos } from "../lib/api"

const MIN_CHARS = 2
/** Long enough that a scanner's burst (~70 ms for 13 digits) finishes before any search runs */
const PAUSE_MS = 150
const NONE: { query: string; products: Product[] } = { query: "", products: [] }

/**
 * Results for what the cashier is typing, fetched once they pause. Until then the previous results
 * stay on screen with fresh = false, so Enter can't pick an item for text that was never searched.
 */
export function useProductSearch(text: string): { results: Product[]; fresh: boolean } {
  const query = text.trim()
  const [found, setFound] = useState(NONE)

  useEffect(() => {
    if (query.length < MIN_CHARS) {
      setFound(NONE)
      return
    }
    let current = true
    const timer = setTimeout(() => {
      void pos.searchProducts(query).then((products) => current && setFound({ query, products }))
    }, PAUSE_MS)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [query])

  return { results: found.products, fresh: query.length < MIN_CHARS || found.query === query }
}
