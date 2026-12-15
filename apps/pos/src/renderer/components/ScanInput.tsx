import { forwardRef, useState, type KeyboardEvent } from "react"
import { defaultSelection, moveSelection } from "../../shared/searchSelection"
import type { Product } from "../../shared/types"
import { useProductSearch } from "../hooks/useProductSearch"
import { SearchResults } from "./SearchResults"

interface Props {
  onBarcode: (barcode: string) => void
  onPick: (product: Product) => void
}

/**
 * Barcode box: the scanner types here like a keyboard and ends with Enter (exact barcode lookup).
 * Typing a name or the last digits of a barcode shows matches: ↑/↓ to choose, Enter to add, Esc to clear.
 */
export const ScanInput = forwardRef<HTMLInputElement, Props>(function ScanInput({ onBarcode, onPick }, ref) {
  const [value, setValue] = useState("")
  const results = useProductSearch(value)
  // An arrow-key choice belongs to the list it was made on; a new list starts from the default
  const [choice, setChoice] = useState<{ list: Product[]; index: number } | null>(null)
  const selected = choice?.list === results ? choice.index : defaultSelection(value, results.length)

  const submit = () => {
    const picked = results[selected]
    if (picked) onPick(picked)
    else if (value.trim()) onBarcode(value)
    setValue("")
  }
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault()
      setChoice({ list: results, index: moveSelection(selected, e.key === "ArrowDown" ? 1 : -1, results.length) })
    } else if (e.key === "Escape") {
      setValue("")
    }
  }

  return (
    <form
      className="relative flex gap-3 border-b border-slate-200 bg-white p-4"
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
    >
      <input
        ref={ref}
        autoFocus
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={onKeyDown}
        placeholder="Scan barcode, or type a name or last digits  (F2)"
        className="flex-1 rounded-xl border-2 border-slate-200 px-4 py-3 text-xl tracking-wide outline-none focus:border-brand"
      />
      <button className="rounded-xl bg-slate-800 px-6 text-lg font-semibold text-white hover:bg-slate-700">Add</button>
      <SearchResults
        results={value.trim() ? results : []}
        selected={selected}
        onPick={(product) => {
          onPick(product)
          setValue("")
        }}
      />
    </form>
  )
})
