import { forwardRef, useState } from "react"

interface Props {
  onSubmit: (barcode: string) => void
}

/** Barcode box: the scanner types here like a keyboard and ends with Enter; cashiers can type too. */
export const ScanInput = forwardRef<HTMLInputElement, Props>(function ScanInput({ onSubmit }, ref) {
  const [value, setValue] = useState("")
  return (
    <form
      className="flex gap-3 border-b border-slate-200 bg-white p-4"
      onSubmit={(e) => {
        e.preventDefault()
        if (value.trim()) onSubmit(value)
        setValue("")
      }}
    >
      <input
        ref={ref}
        autoFocus
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="Scan or type barcode  (F2)"
        className="flex-1 rounded-xl border-2 border-slate-200 px-4 py-3 text-xl tracking-wide outline-none focus:border-brand"
      />
      <button className="rounded-xl bg-slate-800 px-6 text-lg font-semibold text-white hover:bg-slate-700">Add</button>
    </form>
  )
})
