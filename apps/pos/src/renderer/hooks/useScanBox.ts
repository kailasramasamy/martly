import { useState, type KeyboardEvent } from "react"
import { parseQtyPrefix } from "../../shared/cartKeys"
import { defaultSelection, moveSelection } from "../../shared/searchSelection"
import type { Product } from "../../shared/types"
import { useProductSearch } from "./useProductSearch"

export interface ScanBoxActions {
  onBarcode: (barcode: string, qty: number) => void
  onPick: (product: Product, qty: number) => void
  /** "6*" on its own: set the highlighted cart line to 6 */
  onSetQty: (qty: number) => void
}

/**
 * State of the barcode box. "*" is the only quantity marker: "6*" + Enter sets the highlighted line,
 * "6*" + scan (or search) adds 6. Everything else is a normal barcode or search.
 * Only keys the box actually uses are prevented; the rest go on to the cart keys.
 */
export function useScanBox({ onBarcode, onPick, onSetQty }: ScanBoxActions) {
  const [value, setValue] = useState("")
  const { qty, rest } = parseQtyPrefix(value)
  const results = useProductSearch(rest)
  const listOpen = rest !== "" && results.length > 0
  // An arrow-key choice belongs to the list it was made on; a new list starts from the default
  const [choice, setChoice] = useState<{ list: Product[]; index: number } | null>(null)
  const selected = choice?.list === results ? choice.index : defaultSelection(rest, results.length)

  const pick = (product: Product) => {
    onPick(product, qty ?? 1)
    setValue("")
  }
  const submit = () => {
    setValue("")
    const picked = listOpen ? results[selected] : undefined
    if (picked) onPick(picked, qty ?? 1)
    else if (rest) onBarcode(rest, qty ?? 1)
    else if (qty) onSetQty(qty)
  }
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (listOpen && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault()
      setChoice({ list: results, index: moveSelection(selected, e.key === "ArrowDown" ? 1 : -1, results.length) })
    } else if (e.key === "Escape" && value) {
      e.preventDefault()
      setValue("")
    }
  }

  /** "6*" with nothing after it: the count that Enter would give the highlighted line */
  const pendingQty = qty !== null && rest === "" ? qty : null
  return { value, setValue, qty, pendingQty, results: listOpen ? results : [], selected, pick, submit, onKeyDown }
}
