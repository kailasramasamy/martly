import { itemId } from "./mrp"

export const THUMB_SCHEME = "pos-img"

/** Address of a product's cached thumbnail (served by the main process from disk). */
export const thumbnailSrc = (productId: string) => `${THUMB_SCHEME}://thumb/${encodeURIComponent(itemId(productId))}`

/** Address of a product's enlarged photo, for checking it against the pack in hand. */
export const largeImageSrc = (productId: string) => `${THUMB_SCHEME}://large/${encodeURIComponent(itemId(productId))}`
