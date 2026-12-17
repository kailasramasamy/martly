import type { Product } from "./types"

/** One item of the shop's catalogue as it is loaded onto the counter */
export interface CatalogueItem {
  id: string
  barcode: string | null
  name: string
  nameTa: string | null
  hsn: string | null
  gstRate: number | null
  pricePaise: number
  /** Missing in files from before there were MRPs */
  mrpPaise?: number | null
  imageUrl: string | null
  category: string | null
  subcategory: string | null
  brand: string | null
  food: string | null
  /** False for items Martly lists but nobody has confirmed the shop sells */
  stocked: boolean
}

/** An item in the explorer (F5) */
export interface Item extends Product {
  category: string
  subcategory: string
  brand: string | null
  food: string | null
  stocked: boolean
}

export const FOODS = { any: "Veg & non-veg", veg: "Veg only", nonveg: "Non-veg only" } as const
export const MISSING = { none: "Any details", barcode: "No barcode", tax: "No GST rate", photo: "No photo" } as const
/** Rupees, from (inclusive) to (exclusive) */
export const PRICES = {
  any: { label: "Any price", from: 0, to: Infinity },
  low: { label: "Under ₹50", from: 0, to: 50 },
  mid: { label: "₹50–100", from: 50, to: 100 },
  high: { label: "₹100–500", from: 100, to: 500 },
  top: { label: "₹500 and up", from: 500, to: Infinity },
} as const

export interface ItemFilters {
  category: string | null
  subcategory: string | null
  brand: string | null
  food: keyof typeof FOODS
  price: keyof typeof PRICES
  missing: keyof typeof MISSING
  stockedOnly: boolean
}

export const NO_FILTERS: ItemFilters = { category: null, subcategory: null, brand: null, food: "any", price: "any", missing: "none", stockedOnly: true }

export interface ItemQuery extends ItemFilters {
  text: string
  /** The text came from the scanner: only the item with exactly this barcode will do */
  scanned: boolean
}

export interface CategoryCount {
  name: string
  count: number
  subcategories: { name: string; count: number }[]
}

export interface ItemResults {
  /** The first MAX_ITEMS by name */
  items: Item[]
  total: number
  /** What there is to choose from, counted with every other filter applied */
  categories: CategoryCount[]
  brands: { name: string; count: number }[]
}

export const MAX_ITEMS = 200

export interface ItemSales {
  today: number
  /** Today and the six days before it */
  week: number
}

/** The option after this one, round and round: one key per filter */
export function nextKey<T extends string>(options: Record<T, unknown>, current: T): T {
  const keys = Object.keys(options) as T[]
  return keys[(keys.indexOf(current) + 1) % keys.length]
}

/** One row of the category list; only the chosen category shows its subcategories */
export interface GroupRow {
  category: string | null
  subcategory: string | null
  count: number
}

export function categoryRows(categories: CategoryCount[], chosen: string | null): GroupRow[] {
  const all = { category: null, subcategory: null, count: categories.reduce((sum, c) => sum + c.count, 0) }
  return [all, ...categories.flatMap((c) => {
    const row = { category: c.name, subcategory: null, count: c.count }
    if (c.name !== chosen) return [row]
    return [row, ...c.subcategories.map((s) => ({ category: c.name, subcategory: s.name, count: s.count }))]
  })]
}

/** PageUp/PageDown go category by category, past the open one's subcategories. */
export function jumpCategory(rows: GroupRow[], index: number, step: 1 | -1): number {
  for (let i = index + step; i >= 0 && i < rows.length; i += step) if (rows[i].subcategory === null) return i
  return index
}

/** A missing rate is shown as missing: printing it as 0% would pass for a real one. */
export const taxLabel = (p: Pick<Product, "hsn" | "gstRate">): string => (p.gstRate === null ? "GST not set" : `HSN ${p.hsn || "not set"} · GST ${p.gstRate}%`)
