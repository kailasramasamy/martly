import { useState } from "react"
import { PAGE_ROWS } from "../../shared/cartKeys"
import { categoryRows, jumpCategory, type ItemFilters, type ItemResults } from "../../shared/items"

const clamp = (index: number, count: number) => Math.max(0, Math.min(count - 1, index))

/** The explorer's left list: categories or brands, with the row the filters point at. */
export function useItemGroups(results: ItemResults | null, filters: ItemFilters, filter: (change: Partial<ItemFilters>) => void) {
  const [groupBy, setGroupBy] = useState<"category" | "brand">("category")
  const categories = categoryRows(results?.categories ?? [], filters.category)
  const brands = [{ name: null, count: results?.brands.reduce((sum, b) => sum + b.count, 0) ?? 0 }, ...(results?.brands ?? [])]
  const found = groupBy === "category"
    ? categories.findIndex((r) => r.category === filters.category && r.subcategory === filters.subcategory)
    : brands.findIndex((b) => b.name === filters.brand)
  const groupIndex = Math.max(0, found)

  const choose = (i: number) => {
    if (groupBy === "brand") return filter({ brand: brands[clamp(i, brands.length)].name })
    const { category, subcategory } = categories[clamp(i, categories.length)]
    filter({ category, subcategory })
  }
  const step = (by: number) => {
    const page = Math.abs(by) === PAGE_ROWS
    choose(page && groupBy === "category" ? jumpCategory(categories, groupIndex, by > 0 ? 1 : -1) : groupIndex + by)
  }
  return { groupBy, setGroupBy, categories, brands, groupIndex, choose, step }
}
