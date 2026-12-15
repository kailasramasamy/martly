import { useState } from "react"
import { formatRupees } from "../../../shared/billing"
import { ipcErrorMessage } from "../../../shared/errors"
import { paymentProblem, settle, type Payment, type PaymentMethod } from "../../../shared/payments"

const rupeesText = (paise: number) => formatRupees(paise).replace(/\.00$/, "")
const toPaise = (text: string) => Math.round(Number(text) * 100)

/**
 * The payment being taken: parts already accepted (e.g. ₹300 cash) plus the one being entered.
 * Enter accepts the current part; once the bill is covered the sale is saved. Nothing is stored
 * until then, so Esc can still drop everything.
 */
export function usePaymentDraft(payablePaise: number, onSettled: (payments: Payment[]) => Promise<void>) {
  const [parts, setParts] = useState<Payment[]>([])
  const [method, setMethod] = useState<PaymentMethod>("cash")
  const [amount, setAmount] = useState(rupeesText(payablePaise))
  const [reference, setReference] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { duePaise } = settle(payablePaise, parts)
  const current: Payment = { method, amountPaise: toPaise(amount), reference: reference.trim() || undefined }
  const problem = paymentProblem(duePaise, current)
  const settles = settle(payablePaise, [...parts, current]).duePaise === 0

  const startPart = (next: Payment[], nextMethod: PaymentMethod) => {
    setParts(next)
    setMethod(nextMethod)
    setAmount(rupeesText(settle(payablePaise, next).duePaise))
    setReference("")
    setError(null)
  }
  const accept = async () => {
    if (problem || busy) return
    if (!settles) return startPart([...parts, current], method)
    setBusy(true)
    try {
      await onSettled([...parts, current])
    } catch (err) {
      setError(ipcErrorMessage(err))
      setBusy(false)
    }
  }

  return {
    parts, method, amount, setAmount, reference, setReference, busy, error, duePaise, current, problem, settles, accept,
    choose: (m: PaymentMethod) => startPart(parts, m),
    removePart: (index: number) => startPart(parts.filter((_, i) => i !== index), method),
  }
}

export type PaymentDraft = ReturnType<typeof usePaymentDraft>
