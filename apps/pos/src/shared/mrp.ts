import { formatRupees } from "./billing"
import { offPaise } from "./discounts"
import type { CartLine, Product } from "./types"

/** Packs of the same item with another MRP, e.g. old stock, and what they sell for */
export interface SecondPrice {
  mrpPaise: number
  pricePaise: number
}

/** On a bill those packs are a product of their own, so each price has its own row. */
const SECOND = "~2"
export const secondId = (productId: string) => productId + SECOND
export const isSecond = (productId: string) => productId.endsWith(SECOND)
/** The item in the shop's list, whichever of its packs this is */
export const itemId = (productId: string) => (isSecond(productId) ? productId.slice(0, -SECOND.length) : productId)

/** The packs with the second MRP, or null when there's only one */
export const secondPack = (product: Product): Product | null =>
  product.second && { ...product, ...product.second, id: secondId(product.id), second: null }

type Priced = Pick<Product, "mrpPaise" | "pricePaise">
/** Selling above the MRP is against the law */
export const isAboveMrp = ({ mrpPaise, pricePaise }: Priced): boolean => mrpPaise !== null && pricePaise > mrpPaise
export const aboveMrpText = ({ mrpPaise, pricePaise }: Priced): string => `₹${formatRupees(pricePaise)} is above the MRP ₹${formatRupees(mrpPaise ?? 0)}`

/** Worth saying on screen: it costs less than the MRP, or the packs have two */
export const showsMrp = ({ id, mrpPaise, pricePaise, second }: Product): boolean =>
  mrpPaise !== null && (mrpPaise > pricePaise || second !== null || isSecond(id))

/** How much less than the MRPs the bill costs */
/** Below the MRP, and the discounts */
export const savedPaise = (lines: CartLine[]): number =>
  lines.reduce((sum, l) => sum + Math.max(0, (l.product.mrpPaise ?? l.product.pricePaise) - l.product.pricePaise) * l.qty + offPaise(l), 0)

/** Why these can't be the item's other MRP and price, or null */
/** A price and MRP typed on the counter: why they can't be used, or null */
export function priceProblem(product: Pick<Product, "byWeight" | "second">, { pricePaise, mrpPaise }: Pick<Product, "pricePaise" | "mrpPaise">): string | null {
  if (product.byWeight) return "It's sold by weight: change its price per kg (F3)"
  if (!Number.isSafeInteger(pricePaise) || pricePaise <= 0) return "Type the price"
  if (mrpPaise !== null && (!Number.isSafeInteger(mrpPaise) || mrpPaise <= 0)) return "Type the MRP, or leave it empty"
  if (mrpPaise !== null && pricePaise > mrpPaise) return "The price can't be above the MRP"
  if (product.second && mrpPaise === product.second.mrpPaise) return "That's the MRP of its other packs (F4)"
  return null
}

export function secondPriceProblem(product: Pick<Product, "mrpPaise" | "byWeight">, { mrpPaise, pricePaise }: SecondPrice): string | null {
  if (product.byWeight) return "It's sold by weight, so it has no MRP"
  if (!Number.isSafeInteger(mrpPaise) || mrpPaise <= 0) return "Type the MRP on the other packs"
  if (mrpPaise === product.mrpPaise) return "That's the MRP it has already"
  if (!Number.isSafeInteger(pricePaise) || pricePaise <= 0) return "Type the price"
  return pricePaise > mrpPaise ? "The price can't be above the MRP" : null
}
