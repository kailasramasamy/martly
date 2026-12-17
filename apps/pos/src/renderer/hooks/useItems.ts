import { useEffect, useState } from "react"
import { ipcErrorMessage } from "../../shared/errors"
import type { Item, ItemFilters, ItemResults, ItemSales } from "../../shared/items"
import type { Product } from "../../shared/types"
import { pos } from "../lib/api"

const PAUSE_MS = 80

/** The explorer's lists for a search and filters; fresh is false until they match what's on screen. */
export function useItems(text: string, scanned: boolean, filters: ItemFilters) {
  const [found, setFound] = useState<{ text: string; scanned: boolean; filters: ItemFilters; results: ItemResults } | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let current = true
    const show = (results: ItemResults) => {
      if (!current) return
      setFound({ text, scanned, filters, results })
      setError(null)
    }
    const fail = (err: unknown) => current && setError(ipcErrorMessage(err))
    const timer = setTimeout(() => void pos.exploreItems({ ...filters, text, scanned }).then(show, fail), PAUSE_MS)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [text, scanned, filters])

  /** Shows an item as it is now without reading the list again, so it stays where it is; returns the new list */
  const update = (product: Product): Item[] => {
    const items = (found?.results.items ?? []).map((i) => (i.id === product.id ? { ...i, ...product, stocked: i.stocked || product.byWeight } : i))
    setFound((now) => now && { ...now, results: { ...now.results, items } })
    return items
  }
  return { update, results: found?.results ?? null, fresh: found?.text === text && found.scanned === scanned && found.filters === filters, error }
}

/** Units sold of one item; null while loading. */
export function useItemSales(productId: string): ItemSales | null {
  const [sales, setSales] = useState<{ productId: string; units: ItemSales } | null>(null)
  useEffect(() => {
    let current = true
    const none = () => undefined // the rest of the item still shows; the counts stay as a dash
    void pos.itemSales(productId).then((units) => current && setSales({ productId, units }), none)
    return () => {
      current = false
    }
  }, [productId])
  return sales?.productId === productId ? sales.units : null
}
