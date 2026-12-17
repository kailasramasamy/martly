import type { CartLine, Product } from "./types"

/** How a line is counted: pieces, or whole grams of an item sold by weight, whose price is for a kilo */
type Sold = Pick<Product, "byWeight">
type Priced = Pick<Product, "byWeight" | "pricePaise">

/** One weighing; more than this means grams were typed as kilos */
export const MAX_WEIGHING_GRAMS = 50_000
/** One line, after adding up its weighings */
export const MAX_LINE_GRAMS = 999_999
const ASK_KILOS = "Type the weight in kilos, e.g. 0.750 for 750 grams"

export const amountPaise = ({ byWeight, pricePaise }: Priced, qty: number): number =>
  byWeight ? Math.round((pricePaise * qty) / 1000) : pricePaise * qty

/** For item counts: however much it weighs, it is one item */
export const pieces = ({ byWeight }: Sold, qty: number): number => (byWeight ? Math.min(1, qty) : qty)

export const kilosText = (grams: number): string => `${(grams / 1000).toFixed(3)} kg`
/** "3", or "1.250 kg" */
export const qtyText = ({ byWeight }: Sold, qty: number): string => (byWeight ? kilosText(qty) : String(qty))
/** "40.00", or "40.00/kg" */
export const rateText = ({ byWeight, pricePaise }: Priced): string => `${(pricePaise / 100).toFixed(2)}${byWeight ? "/kg" : ""}`

/** Grams of a weight typed in kilos, or what's wrong with it */
export function parseKilos(text: string): number | string {
  const typed = text.trim()
  if (!/^(\d+(\.\d{0,3})?|\.\d{1,3})$/.test(typed)) return ASK_KILOS
  return gramsOf(Number(typed))
}

function gramsOf(kilos: number): number | string {
  const grams = Math.round(kilos * 1000)
  if (grams <= 0) return ASK_KILOS
  return grams > MAX_WEIGHING_GRAMS ? `Over ${MAX_WEIGHING_GRAMS / 1000} kg. ${ASK_KILOS}` : grams
}

/** The quantity meant by the number in "6*" or "1.250*", or why this item can't have it */
export function typedQty(product: Sold & Pick<Product, "name">, typed: number): number | string {
  if (product.byWeight) return gramsOf(typed)
  return Number.isInteger(typed) ? typed : `${product.name} is sold by the piece: type a whole number`
}

export const lineText = ({ product, qty }: CartLine): string => `${qtyText(product, qty)} × ${rateText(product)}`
