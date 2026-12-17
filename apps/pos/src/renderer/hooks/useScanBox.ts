import { useRef, useState, type KeyboardEvent } from "react"
import { parseQtyPrefix } from "../../shared/cartKeys"
import { createScanDetector, scannedBarcode } from "../../shared/scanner"
import { defaultSelection, isFullBarcode, moveSelection } from "../../shared/searchSelection"
import type { Product } from "../../shared/types"
import { useProductSearch } from "./useProductSearch"

export interface ScanBoxActions {
  /** scanned: it came from the scanner, not from typing. Resolves to false when no item has that barcode */
  onBarcode: (barcode: string, qty: number | null, scanned: boolean) => Promise<boolean>
  /** qty: the number in "6*", null without one */
  onPick: (product: Product, qty: number | null) => void
  /** "6*" on its own: set the highlighted cart line to 6 */
  onSetQty: (qty: number) => void
  /** Enter in the empty box */
  onEnter: () => void
}

/**
 * State of the barcode box. "*" is the only quantity marker: "6*" + Enter sets the highlighted line,
 * "6*" + scan (or search) adds 6. Everything else is a normal barcode or search.
 * Only keys the box actually uses are prevented; the rest go on to the cart keys.
 */
export function useScanBox({ onBarcode, onPick, onSetQty, onEnter }: ScanBoxActions) {
  const [value, setValue] = useState("")
  const { qty, rest } = parseQtyPrefix(value)
  const { results, fresh } = useProductSearch(rest)
  const listOpen = rest !== "" && results.length > 0
  // An arrow-key choice belongs to the list it was made on; a new list starts from the default
  const [choice, setChoice] = useState<{ list: Product[]; index: number } | null>(null)
  const selected = choice?.list === results ? choice.index : defaultSelection(rest, results.length)

  const pick = (product: Product) => {
    onPick(product, qty)
    setValue("")
  }
  const detector = useRef(createScanDetector())
  const scanned = useRef<string | null>(null)
  const submit = async () => {
    setValue("")
    const code = scanned.current
    scanned.current = null
    if (code) return void (await onBarcode(scannedBarcode(rest, code), qty, true))
    // a row chosen with the arrows is meant as seen; the pre-selected one only counts if it's for this text
    const picked = listOpen && (fresh || choice?.list === results) ? results[selected] : undefined
    if (picked) return onPick(picked, qty)
    if (!rest) return qty ? onSetQty(qty) : onEnter()
    const found = await onBarcode(rest, qty, false)
    if (!found && !fresh && !isFullBarcode(rest)) bringBack(value)
  }
  /** Enter came before the search ran: show the matches after all, selected so a new scan replaces the text. */
  const bringBack = (text: string) => {
    setValue((now) => (now === "" ? text : now))
    requestAnimationFrame(() => {
      const box = document.activeElement
      if (box instanceof HTMLInputElement && box.value === text) box.select()
    })
  }
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    scanned.current = detector.current.push(e.key, e.timeStamp)
    // Enter still held down from a window that just closed
    if (e.key === "Enter" && e.repeat) return e.preventDefault()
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
