import { useState, type KeyboardEvent } from "react"
import { PAGE_ROWS } from "../../shared/cartKeys"
import { FOODS, MISSING, nextKey, NO_FILTERS, PRICES, type Item, type ItemFilters } from "../../shared/items"
import type { Product } from "../../shared/types"
import { useItemGroups } from "./useItemGroups"
import { useItems } from "./useItems"

const MOVES: Record<string, number> = { ArrowUp: -1, ArrowDown: 1, PageUp: -PAGE_ROWS, PageDown: PAGE_ROWS }
const FILTER_NAMES = Object.keys(NO_FILTERS) as (keyof ItemFilters)[]

/** The search text and filters; back at the starting choices it is NO_FILTERS itself, so Esc knows there's nothing to undo. */
function useSearch() {
  const [{ text, scanned }, setSearch] = useState({ text: "", scanned: false })
  const setText = (next: string, fromScanner = false) => setSearch({ text: next, scanned: fromScanner })
  const [filters, setFilters] = useState<ItemFilters>(NO_FILTERS)
  const filter = (change: Partial<ItemFilters>) => setFilters((now) => {
    const next = { ...now, ...change }
    return FILTER_NAMES.every((name) => next[name] === NO_FILTERS[name]) ? NO_FILTERS : next
  })
  /** Undoes one thing for Esc, the search first; false when there's nothing left to undo */
  const undo = (): boolean => {
    if (!text && filters === NO_FILTERS) return false
    if (text) setText("")
    else setFilters(NO_FILTERS)
    return true
  }
  return { text, scanned, setText, filters, filter, undo }
}

/**
 * What is searched, filtered and highlighted in the item explorer. The search box always has focus;
 * ← → choose which list the up and down keys move in, and moving in the left list filters at once.
 */
export function useItemExplorer() {
  const search = useSearch()
  const { text, filters, filter } = search
  const [pane, setPane] = useState<"groups" | "items">("groups")
  const { results, fresh, error, update } = useItems(text, search.scanned, filters)
  const groups = useItemGroups(results, filters, filter)
  // the highlighted item belongs to the list it was chosen in; a new list starts at the top
  const [choice, setChoice] = useState<{ list: Item[]; index: number } | null>(null)
  const items = results?.items ?? []
  const index = choice && choice.list === results?.items ? choice.index : 0

  const chooseItem = (i: number) => {
    setPane("items")
    if (results) setChoice({ list: results.items, index: Math.max(0, Math.min(items.length - 1, i)) })
  }
  const chooseGroup = (i: number) => {
    setPane("groups")
    groups.choose(i)
  }
  const setText = (next: string, fromScanner = false) => {
    search.setText(next, fromScanner)
    if (next) setPane("items")
  }
  const switchGroups = () => {
    groups.setGroupBy(groups.groupBy === "category" ? "brand" : "category")
    setPane("groups")
  }
  const actions: Record<string, () => void> = {
    ArrowLeft: () => setPane("groups"),
    ArrowRight: () => setPane("items"),
    Tab: switchGroups,
    F6: () => filter({ food: nextKey(FOODS, filters.food) }),
    F7: () => filter({ price: nextKey(PRICES, filters.price) }),
    F8: () => filter({ missing: nextKey(MISSING, filters.missing) }),
    F9: () => filter({ stockedOnly: !filters.stockedOnly }),
  }
  /** True when the key was used */
  const onKey = (e: KeyboardEvent): boolean => {
    if (e.key in MOVES) {
      if (pane === "items") chooseItem(index + MOVES[e.key])
      // the rows are about to change until fresh; moving on the old ones would land somewhere else
      else if (fresh) groups.step(MOVES[e.key])
    } else if (e.key in actions) {
      if (!e.repeat) actions[e.key]()
    } else return false
    return true
  }
  return { ...search, ...groups, setText, pane, setPane, results, fresh, error, items, index, chooseGroup, chooseItem, onKey, update: (product: Product) => setChoice({ list: update(product), index }), selected: items[index] as Item | undefined }
}

export type ItemExplorer = ReturnType<typeof useItemExplorer>
