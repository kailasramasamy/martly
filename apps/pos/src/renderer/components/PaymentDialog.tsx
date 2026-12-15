import { useState } from "react"
import { formatRupees } from "../../shared/billing"
import { ipcErrorMessage } from "../../shared/errors"

interface Props {
  payablePaise: number
  onConfirm: (tenderedPaise: number) => Promise<void>
  onCancel: () => void
}

const NOTES = [100, 200, 500, 2000]

export function PaymentDialog({ payablePaise, onConfirm, onCancel }: Props) {
  const [rupees, setRupees] = useState(String(payablePaise / 100))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const tenderedPaise = Math.round(Number(rupees) * 100)
  const enough = Number.isFinite(tenderedPaise) && tenderedPaise >= payablePaise

  const confirm = async () => {
    if (!enough || busy) return
    setBusy(true)
    try {
      await onConfirm(tenderedPaise)
    } catch (err) {
      setError(ipcErrorMessage(err))
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center bg-slate-900/50" onKeyDown={(e) => {
        if (e.key !== "Escape") return
        e.preventDefault() // handled here; the cart must not act on it too
        onCancel()
      }}>
      <form
        className="w-[440px] space-y-5 rounded-2xl bg-white p-6 shadow-xl"
        onSubmit={(e) => {
          e.preventDefault()
          void confirm()
        }}
      >
        <div className="flex items-baseline justify-between">
          <h2 className="text-xl font-semibold">Cash payment</h2>
          <span className="text-3xl font-bold tabular-nums">₹{formatRupees(payablePaise)}</span>
        </div>
        <label className="block">
          <span className="text-sm text-slate-500">Cash received</span>
          <input
            autoFocus
            inputMode="decimal"
            value={rupees}
            onFocus={(e) => e.target.select()}
            onChange={(e) => setRupees(e.target.value)}
            className="mt-1 w-full rounded-xl border-2 border-slate-200 px-4 py-3 text-3xl font-semibold tabular-nums outline-none focus:border-brand"
          />
        </label>
        <QuickCash onPick={(n) => setRupees(String(n))} />
        <ChangeRow changePaise={enough ? tenderedPaise - payablePaise : null} />
        {error && <p className="text-sm text-red-600">{error}</p>}
        <Actions onCancel={onCancel} canSubmit={enough && !busy} busy={busy} />
      </form>
    </div>
  )
}

function QuickCash({ onPick }: { onPick: (rupees: number) => void }) {
  return (
    <div className="grid grid-cols-4 gap-2">
      {NOTES.map((n) => (
        <button key={n} type="button" onClick={() => onPick(n)} className="rounded-lg bg-slate-100 py-2 font-semibold hover:bg-slate-200">
          ₹{n}
        </button>
      ))}
    </div>
  )
}

function ChangeRow({ changePaise }: { changePaise: number | null }) {
  return (
    <div className="flex justify-between rounded-xl bg-emerald-50 px-4 py-3 text-lg">
      <span>Change to return</span>
      <span className="font-bold tabular-nums">{changePaise === null ? "—" : `₹${formatRupees(changePaise)}`}</span>
    </div>
  )
}

function Actions({ onCancel, canSubmit, busy }: { onCancel: () => void; canSubmit: boolean; busy: boolean }) {
  return (
    <div className="flex gap-3">
      <button type="button" onClick={onCancel} className="flex-1 rounded-xl border border-slate-200 py-3 hover:bg-slate-50">
        Cancel (Esc)
      </button>
      <button disabled={!canSubmit} className="flex-[2] rounded-xl bg-brand py-3 text-lg font-bold text-white hover:bg-brand-dark disabled:bg-slate-300">
        {busy ? "Saving…" : "Save & print (Enter)"}
      </button>
    </div>
  )
}
