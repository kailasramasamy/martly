import { formatRupees } from "../../shared/billing"
import type { BillTotals } from "../../shared/types"
import { missedText, type MissedScan } from "../../shared/unlisted"

interface Props {
  totals: BillTotals
  /** Below the MRPs */
  savedPaise: number
  missed: MissedScan[]
  onPay: () => void
  onHold: () => void
  onClear: () => void
}

export function TotalsPanel({ totals, savedPaise, missed, onPay, onHold, onClear }: Props) {
  const empty = totals.itemCount === 0 && missed.length === 0
  const row = (label: string, paise: number) => (
    <div className="flex justify-between text-slate-600">
      <span>{label}</span>
      <span className="tabular-nums">{formatRupees(paise)}</span>
    </div>
  )
  return (
    <div className="flex flex-col gap-4 rounded-2xl bg-white p-5 shadow-sm">
      <div className="space-y-1.5 text-sm">
        {row(`Items (${totals.itemCount})`, totals.grossPaise)}
        {row("Taxable value", totals.taxablePaise)}
        {row("CGST", totals.cgstPaise)}
        {row("SGST", totals.sgstPaise)}
        {totals.roundOffPaise !== 0 && row("Round off", totals.roundOffPaise)}
      </div>
      <div className="flex items-baseline justify-between border-t border-slate-200 pt-4">
        <span className="text-lg font-semibold">Total</span>
        <span className="text-4xl font-bold tabular-nums">₹{formatRupees(totals.payablePaise)}</span>
      </div>
      {savedPaise > 0 && <p className="rounded-xl bg-emerald-50 px-4 py-2 text-center font-semibold text-emerald-800">Customer saves ₹{formatRupees(savedPaise)}</p>}
      {missed.length > 0 && <p className="rounded-xl bg-red-600 px-4 py-2 text-center text-lg font-semibold text-white">{missedText(missed)}</p>}
      <button
        disabled={empty}
        onClick={onPay}
        className="rounded-xl bg-brand py-4 text-xl font-bold text-white hover:bg-brand-dark disabled:bg-slate-300"
      >
        Pay (F12)
      </button>
      <div className="flex gap-3">
        <button disabled={empty} onClick={onHold} className="flex-1 rounded-xl border border-slate-200 py-2 text-slate-600 hover:bg-slate-50 disabled:opacity-40">
          Hold bill (F3)
        </button>
        <button disabled={empty} onClick={onClear} className="flex-1 rounded-xl border border-slate-200 py-2 text-slate-600 hover:bg-slate-50 disabled:opacity-40">
          Clear bill (F9)
        </button>
      </div>
    </div>
  )
}
