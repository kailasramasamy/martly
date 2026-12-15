import { useEffect, useState } from "react"
import type { Product } from "../../shared/types"
import { pos } from "../lib/api"

const MIN_CHARS = 2
/** Long enough that a scanner's burst (~70 ms for 13 digits) finishes before any search runs */
const PAUSE_MS = 150

/** Results for what the cashier is typing, fetched once they pause. */
export function useProductSearch(query: string): Product[] {
  const [results, setResults] = useState<Product[]>([])

  useEffect(() => {
    const text = query.trim()
    if (text.length < MIN_CHARS) {
      setResults((current) => (current.length === 0 ? current : []))
      return
    }
    let current = true
    const timer = setTimeout(() => {
      void pos.searchProducts(text).then((found) => current && setResults(found))
    }, PAUSE_MS)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [query])

  return results
}
