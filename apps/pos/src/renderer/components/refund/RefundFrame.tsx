import { useState, type ReactNode } from "react"
import { formatRupees } from "../../../shared/billing"
import { useScanGuard } from "../../hooks/useScanGuard"
import { keepFocus } from "../../lib/focus"

export function RefundFrame({ title, wide = false, children }: { title: string; wide?: boolean; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center bg-slate-900/50" onMouseDown={keepFocus} onKeyDown={(e) => {
        // every button has its own key; Tab would only take the keyboard out of this window
        if (e.key === "Tab") e.preventDefault()
      }}>
      <div className={`flex max-h-[92vh] max-w-[95vw] flex-col overflow-hidden rounded-2xl bg-white shadow-xl ${wide ? "w-[1000px]" : "w-[760px]"}`}>
        <h2 className="border-b border-slate-200 px-8 py-5 text-xl font-semibold">{title}</h2>
        {children}
      </div>
    </div>
  )
}

/** Stays until Enter is pressed by hand, so the amount is read. */
export function MoneyDone({ label, paise, onClose }: { label: string; paise: number; onClose: () => void }) {
  const [scanned, setScanned] = useState(false)
  useScanGuard(true, () => setScanned(true))
  return (
    <div className="space-y-6 p-8" onKeyDown={(e) => {
        // the Enter that confirmed the refund may still be held down
        if (e.key === "Enter" && e.repeat) e.preventDefault()
        if (e.key !== "Escape") return
        e.preventDefault()
        onClose()
      }}>
      <div className="rounded-xl bg-emerald-50 p-6 text-center">
        <div className="text-lg text-emerald-900">{label}</div>
        <div className="text-5xl font-bold tabular-nums text-emerald-900">₹{formatRupees(paise)}</div>
      </div>
      {scanned && <p className="text-center font-medium text-red-600">Scan not added: press Enter first, then close Past bills and scan again</p>}
      <button autoFocus onClick={onClose} className="w-full rounded-xl bg-brand py-3 text-lg font-bold text-white hover:bg-brand-dark">Done (Enter)</button>
    </div>
  )
}
