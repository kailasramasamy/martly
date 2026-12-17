import { useState } from "react"
import type { Item } from "../../../shared/items"
import type { Product } from "../../../shared/types"
import { SecondPriceDialog } from "../mrp/SecondPriceDialog"
import { KgPriceDialog } from "../weight/KgPriceDialog"
import { BarcodeDialog } from "./BarcodeDialog"
import { PriceDialog } from "./PriceDialog"

/** What a manager can fix about an item on the counter */
export type FixWhat = "price" | "kilo" | "second" | "barcode"
export const FIX_KEYS: Record<string, FixWhat> = { F2: "price", F3: "kilo", F4: "second", F8: "barcode" }

interface Fixing {
  item: Item
  what: FixWhat
}

/** item: the one to fix, or null when nothing may be fixed now (not a manager, or the item is still loading) */
export function useFixes(item: Item | null, onFixed: (product: Product) => void) {
  const [fixing, setFixing] = useState<Fixing | null>(null)
  const openFix = (what: FixWhat) => () => {
    // an item sold by weight has only a price per kilo
    if (item && (what === "kilo" || what === "barcode" || !item.byWeight)) setFixing({ item, what })
  }
  const fixed = (product: Product) => {
    onFixed(product)
    setFixing(null)
  }
  /** The barcode window stays open for the next pack */
  const changed = (product: Product) => onFixed(product)
  return { fixing, openFix, fixed, changed, closeFix: () => setFixing(null) }
}

interface WindowProps {
  fixing: Fixing
  onSaved: (product: Product) => void
  onChanged: (product: Product) => void
  onClose: () => void
}

export function FixWindow({ fixing, onSaved, onChanged, onClose }: WindowProps) {
  if (fixing.what === "barcode") return <BarcodeDialog product={fixing.item} onSaved={onChanged} onClose={onClose} />
  const Dialog = { kilo: KgPriceDialog, second: SecondPriceDialog, price: PriceDialog }[fixing.what]
  return <Dialog product={fixing.item} onSaved={onSaved} onClose={onClose} />
}
