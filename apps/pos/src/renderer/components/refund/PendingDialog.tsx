import { useEffect, useRef, useState } from "react"
import { formatRupees } from "../../../shared/billing"
import { ipcErrorMessage } from "../../../shared/errors"
import { METHOD_LABEL } from "../../../shared/payments"
import type { PendingMoney } from "../../../shared/refunds"
import { useLoneKeys } from "../../hooks/useLoneKeys"
import { RefundFrame } from "./RefundFrame"

/**
 * At the start, when the POS stopped while money was being sent. It must be answered, and only with Y or N:
 * an Enter left over from before the power cut must not decide it.
 */
export function PendingDialog({ pending, onAnswer }: { pending: PendingMoney; onAnswer: (moved: boolean) => Promise<void> }) {
  const { request, invoiceNo, paise } = pending
  const box = useRef<HTMLDivElement>(null)
  const busy = useRef(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => box.current?.focus(), [])

  const answer = (moved: boolean) => {
    if (busy.current) return
    busy.current = true
    onAnswer(moved).catch((err: unknown) => setError(ipcErrorMessage(err))).finally(() => { busy.current = false })
  }
  const onKeyDown = useLoneKeys({ y: () => answer(true), n: () => answer(false) })
  const by = METHOD_LABEL[request.input.method]
  const question = request.action === "undo" ? `Did the customer give back this money (${by})?` : `Was this money sent to the customer (${by})?`
  const button = "flex-1 rounded-xl py-3 text-lg font-bold"
  return (
    <RefundFrame title={`Bill ${invoiceNo}: the POS stopped before this was finished`}>
      <div ref={box} tabIndex={-1} className="space-y-6 p-8 outline-none" onKeyDown={onKeyDown}>
        <div className="rounded-xl bg-amber-50 p-6 text-center text-amber-900">
          <div className="text-lg">{question}</div>
          <div className="text-5xl font-bold tabular-nums">₹{formatRupees(paise)}</div>
        </div>
        <p className="text-center text-slate-600">Check the {request.input.method === "cash" ? "drawer" : request.input.method === "upi" ? "UPI app" : "card machine"} before you answer. "Yes" records it; "No" changes nothing.</p>
        {error && <p className="text-center text-red-600">{error}</p>}
        <div className="flex gap-3">
          <button tabIndex={-1} onClick={() => answer(false)} className={`${button} border border-slate-300 hover:bg-slate-50`}>No (N)</button>
          <button tabIndex={-1} onClick={() => answer(true)} className={`${button} bg-brand text-white hover:bg-brand-dark`}>Yes (Y)</button>
        </div>
      </div>
    </RefundFrame>
  )
}
