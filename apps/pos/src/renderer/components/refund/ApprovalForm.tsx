import type { KeyboardEvent } from "react"
import { formatRupees } from "../../../shared/billing"
import { METHOD_LABEL, type PaymentMethod } from "../../../shared/payments"
import { REASONS, type RefundLine } from "../../../shared/refunds"
import type { SavedBill } from "../../../shared/types"
import type { Approval } from "../../hooks/useApproval"
import { useScanGuard } from "../../hooks/useScanGuard"

const METHOD_KEYS: Record<string, PaymentMethod> = { F5: "cash", F6: "upi", F7: "card" }

interface Props {
  approval: Approval
  bill: SavedBill
  /** What is being approved, shown by name so a wrong item is seen before any money moves */
  lines: RefundLine[]
  amountLabel: string
  paise: number
  hint: string
  submitLabel: string
  onSubmit: () => Promise<void>
  onBack: () => void
}

/** Where the manager approves. The PIN box keeps focus: F5–F7 choose the method, ↑ ↓ the reason, Enter confirms. */
export function ApprovalForm({ approval, bill, lines, amountLabel, paise, hint, submitLabel, onSubmit, onBack }: Props) {
  const { pin, setPin, pinReady, busy, error } = approval
  useScanGuard(true, () => setPin(""))
  const back = () => {
    if (!busy) onBack() // once it is being saved it can't be called back
  }
  return (
    <form className="flex min-h-0" onKeyDown={(e) => handleKey(e, approval, back)} onSubmit={(e) => { e.preventDefault(); void onSubmit() }}>
      <div className="flex w-[380px] shrink-0 flex-col justify-between gap-5 border-r border-slate-200 bg-slate-50 p-8">
        <ApprovedItems bill={bill} lines={lines} />
        <div>
          <div className="text-slate-600">{amountLabel}</div>
          <div className="text-4xl font-bold tabular-nums">₹{formatRupees(paise)}</div>
        </div>
      </div>
      <div className="min-w-0 flex-1 space-y-5 overflow-y-auto p-8">
        <Choices approval={approval} hint={hint} />
        <label className="block">
          <span className="text-sm text-slate-500">Manager PIN</span>
          <input autoFocus type="password" inputMode="numeric" autoComplete="off" maxLength={8} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
            className="mt-1 w-full rounded-xl border-2 border-slate-200 px-4 py-3 text-2xl tracking-[0.4em] outline-none focus:border-brand" />
        </label>
        {pinReady === false && <p className="text-red-600">No manager PIN yet. Close this and set one in Settings (F11).</p>}
        {error && <p className="text-red-600">{error}</p>}
        <div className="flex gap-3">
          <button type="button" tabIndex={-1} onClick={back} className="flex-1 rounded-xl border border-slate-300 py-3 hover:bg-slate-50">Back (Esc)</button>
          <button tabIndex={-1} disabled={busy || !pin || !pinReady} className="flex-[2] rounded-xl bg-red-600 py-3 text-lg font-bold text-white hover:bg-red-700 disabled:bg-slate-300">
            {busy ? "Checking…" : submitLabel}
          </button>
        </div>
      </div>
    </form>
  )
}

function handleKey(e: KeyboardEvent, { kind, setMethod, reason, setReason }: Approval, back: () => void): void {
  const reasons = REASONS[kind]
  const moveReason = (by: number) => setReason(reasons[(reasons.indexOf(reason) + by + reasons.length) % reasons.length])
  if (e.key in METHOD_KEYS) {
    if (!e.repeat) setMethod(METHOD_KEYS[e.key])
  } else if (e.key === "ArrowUp" || e.key === "ArrowDown") moveReason(e.key === "ArrowUp" ? -1 : 1)
  else if (e.key === "Escape") back()
  else if (e.key !== "Enter" || !e.repeat) return
  e.preventDefault()
}

/** As many as fit on a small counter screen */
const MAX_NAMES = 8

function ApprovedItems({ bill, lines }: { bill: SavedBill; lines: RefundLine[] }) {
  const shown = lines.length > MAX_NAMES ? lines.slice(0, MAX_NAMES - 1) : lines
  const more = lines.slice(shown.length).reduce((sum, l) => sum + l.qty, 0)
  return (
    <ul data-approved className="space-y-2 font-medium text-slate-900">
      {shown.map((l) => <li key={l.lineNo} className="flex gap-2"><span className="shrink-0 tabular-nums">{l.qty} ×</span><span>{bill.lines[l.lineNo - 1].product.name}</span></li>)}
      {more > 0 && <li className="text-slate-600">and {more} more {more === 1 ? "item" : "items"}</li>}
    </ul>
  )
}

/** How the money moves, and why */
function Choices({ approval: { kind, method, setMethod, reason, setReason }, hint }: { approval: Approval; hint: string }) {
  return (
    <>
        <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-100 p-1">
          {Object.entries(METHOD_KEYS).map(([key, m]) => (
            <button key={m} type="button" tabIndex={-1} onClick={() => setMethod(m)} className={`rounded-lg py-2 font-semibold ${m === method ? "bg-white text-brand shadow-sm" : "text-slate-500 hover:text-slate-800"}`}>
              {METHOD_LABEL[m]} <span className="text-xs font-normal">({key})</span>
            </button>
          ))}
        </div>
        <p className="rounded-xl bg-sky-50 px-4 py-2 text-sky-900">{hint}</p>
        <div>
          <div className="mb-1 text-sm text-slate-500">Reason (↑ ↓)</div>
          <div className="grid grid-cols-2 gap-2">
            {REASONS[kind].map((r) => (
              <button key={r} type="button" tabIndex={-1} onClick={() => setReason(r)} className={`rounded-lg border px-3 py-2 text-left ${r === reason ? "border-brand bg-brand/5 font-semibold text-brand" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>{r}</button>
            ))}
          </div>
        </div>
    </>
  )
}
