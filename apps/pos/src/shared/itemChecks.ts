/** Lists a manager goes through to fix the catalogue, here or in Martly; in the F6 menu */
export const ITEM_CHECKS = {
  changed: "Prices changed on this counter",
  coded: "Barcodes added on this counter",
  barcode: "Items without a barcode",
  tax: "Items without a GST rate",
  photo: "Items without a photo",
} as const

export type ItemCheck = keyof typeof ITEM_CHECKS

export interface CheckedItem {
  id: string
  name: string
  barcode: string | null
  /** Added on the counter beside the main one */
  extraBarcodes: string[]
  pricePaise: number
  mrpPaise: number | null
  /** The latest change made here, in the lists of changes: what it was (a price or a barcode), who and when */
  change: { was: string | null; staffName: string; at: string } | null
}

/** One of an item's barcodes; Martly's main one can't be removed on the counter */
export interface ItemBarcode {
  barcode: string
  main: boolean
  fromMartly: boolean
}

export interface CheckedItems {
  /** The first ones only, when there are very many */
  items: CheckedItem[]
  total: number
}
