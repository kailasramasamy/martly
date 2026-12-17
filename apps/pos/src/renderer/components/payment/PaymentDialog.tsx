import { useEffect, useRef, type KeyboardEvent } from "react"
import { formatRupees } from "../../../shared/billing"
import { METHOD_LABEL, type Payment, type PaymentMethod } from "../../../shared/payments"
import type { Buyer } from "../../../shared/gstin"
import type { StoreInfo } from "../../../shared/types"
import { useScanGuard } from "../../hooks/useScanGuard"
import { keepFocus } from "../../lib/focus"
import { MethodPanel } from "./MethodPanel"
import { PaidParts } from "./PaidParts"
import { usePaymentDraft, type PaymentDraft } from "./usePaymentDraft"

interface Props {
  payablePaise: number
  /** Taken off the items, shown above the amounts */
  discountPaise: number
  /** What has to happen before it can be paid */
  warning: string | null
  /** F8, before any part is paid; null while it is open */
  onDiscount: (() => void) | null
  /** F4: a business bill, before any part is paid */
  onBuyer: (() => void) | null
  buyer: Buyer | null
  store: StoreInfo
  onConfirm: (payments: Payment[]) => Promise<void>
  onCancel: () => void
}

const METHOD_KEYS: Record<string, PaymentMethod> = { F5: "cash", F6: "upi", F7: "card" }
const AMOUNT_LABEL: Record<PaymentMethod, string> = { cash: "Cash received", upi: "UPI amount", card: "Card amount" }

export function PaymentDialog({ payablePaise: billPaise, discountPaise, warning, onDiscount, onBuyer, buyer, store, onConfirm, onCancel }: Props) {
  const draft = usePaymentDraft(billPaise, onConfirm)
  useScanGuard(true, draft.rejectScan)
  const amountRef = useRef<HTMLInputElement>(null)
  // a new method or part starts with the amount selected, ready to type over
  useEffect(() => {
    amountRef.current?.focus()
    amountRef.current?.select()
  }, [draft.round])

  // once saving has started the bill can't be called back, so cancelling would only mislead
  const cancel = () => {
    if (!draft.busy) onCancel()
  }
  const onKeyDown = (e: KeyboardEvent) => {
    const method = METHOD_KEYS[e.key]
    if (method) draft.choose(method)
    else if ((e.key === "F8" || e.key === "F4") && draft.parts.length === 0 && !draft.busy) (e.key === "F8" ? onDiscount : onBuyer)?.()
    else if (e.key === "Escape") cancel()
    else if (e.key !== "Enter" || !e.repeat) return
    e.preventDefault() // handled here; the cart must not act on it too
  }

  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center bg-slate-900/50" onMouseDown={keepFocus} onKeyDown={onKeyDown}>
      <form className="w-[560px] space-y-4 rounded-2xl bg-white p-6 shadow-xl" onSubmit={(e) => { e.preventDefault(); if (!warning) void draft.accept() }}>
        <div className="flex items-baseline justify-between">
          <h2 className="text-xl font-semibold">Payment</h2>
          <span className="text-3xl font-bold tabular-nums">₹{formatRupees(draft.payablePaise)}</span>
        </div>
        <Extras discountPaise={discountPaise} buyer={buyer} canChange={draft.parts.length === 0} />
        {warning && <p className="font-semibold text-red-600">{warning}</p>}
        <MethodTabs active={draft.method} onPick={draft.choose} />
        <PaidParts parts={draft.parts} duePaise={draft.duePaise} onRemove={draft.removePart} />
        <AmountFields draft={draft} amountRef={amountRef} />
        <MethodPanel draft={draft} store={store} />
        {(draft.error ?? (draft.amount && draft.problem)) && <p className="text-sm text-red-600">{draft.error ?? draft.problem}</p>}
        <Actions draft={draft} blocked={warning !== null} onCancel={cancel} />
      </form>
    </div>
  )
}

/** The discount and the business buyer, and the keys that change them before anything is paid */
function Extras({ discountPaise, buyer, canChange }: { discountPaise: number; buyer: Buyer | null; canChange: boolean }) {
  return (
    <div className="space-y-1 text-sm text-slate-500">
      <p className="flex justify-between">
        {discountPaise > 0 ? <span className="font-semibold text-emerald-700">Discount ₹{formatRupees(discountPaise)} taken off</span> : <span />}
        {canChange && <span>Discount on the bill (F8)</span>}
      </p>
      <p className="flex justify-between">
        {buyer ? <span className="font-semibold text-slate-800">Business bill: {buyer.name}, {buyer.gstin}</span> : <span />}
        {canChange && <span>Business bill (F4)</span>}
      </p>
    </div>
  )
}

function MethodTabs({ active, onPick }: { active: PaymentMethod; onPick: (m: PaymentMethod) => void }) {
  return (
    <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-100 p-1">
      {Object.entries(METHOD_KEYS).map(([key, m]) => (
        <button key={m} type="button" tabIndex={-1} onClick={() => onPick(m)}
          className={`rounded-lg py-2 font-semibold ${m === active ? "bg-white text-brand shadow-sm" : "text-slate-500 hover:text-slate-800"}`}>
          {METHOD_LABEL[m]} <span className="text-xs font-normal">({key})</span>
        </button>
      ))}
    </div>
  )
}

function AmountFields({ draft, amountRef }: { draft: PaymentDraft; amountRef: React.RefObject<HTMLInputElement | null> }) {
  return (
    <div className="flex gap-3">
      <label className="block flex-1">
        <span className="text-sm text-slate-500">{AMOUNT_LABEL[draft.method]}</span>
        <input ref={amountRef} autoFocus inputMode="decimal" placeholder={formatRupees(draft.duePaise)} value={draft.amount} onChange={(e) => draft.setAmount(e.target.value)}
          className="mt-1 w-full rounded-xl border-2 border-slate-200 px-4 py-3 text-3xl font-semibold tabular-nums outline-none focus:border-brand" />
      </label>
      {draft.method !== "cash" && (
        <label className="block w-44">
          <span className="text-sm text-slate-500">{draft.method === "upi" ? "UPI ref, last digits" : "Approval / last 4"}</span>
          <input value={draft.reference} maxLength={40} placeholder="optional" onChange={(e) => draft.setReference(e.target.value)}
            className="mt-1 w-full rounded-xl border-2 border-slate-200 px-3 py-4 text-lg outline-none focus:border-brand" />
        </label>
      )}
    </div>
  )
}

/** blocked: nothing may be taken yet, not even a part, as it could then not be changed */
function Actions({ draft, blocked, onCancel }: { draft: PaymentDraft; blocked: boolean; onCancel: () => void }) {
  const label = draft.busy ? "Saving…" : draft.settles ? "Save & print (Enter)" : draft.problem ? "Enter an amount, or F5 / F6 / F7" : `Take part, ₹${formatRupees(draft.duePaise - draft.current.amountPaise)} left (Enter)`
  return (
    <div className="flex gap-3">
      <button type="button" disabled={draft.busy} onClick={onCancel} className="disabled:text-slate-300 flex-1 rounded-xl border border-slate-200 py-3 hover:bg-slate-50">
        Cancel (Esc)
      </button>
      <button disabled={!!draft.problem || draft.busy || blocked} className="flex-[2] rounded-xl bg-brand py-3 text-lg font-bold text-white hover:bg-brand-dark disabled:bg-slate-300">
        {label}
      </button>
    </div>
  )
}
