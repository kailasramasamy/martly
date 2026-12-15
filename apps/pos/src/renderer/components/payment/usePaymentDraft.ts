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
export function usePaymentDraft(billPaise: number, onSettled: (payments: Payment[]) => Promise<void>) {
  // fixed while the dialog is open: saving empties the cart behind it
  const [payablePaise] = useState(billPaise)
  const [parts, setParts] = useState<Payment[]>([])
  const [method, setMethod] = useState<PaymentMethod>("cash")
  const [amount, setAmount] = useState(rupeesText(payablePaise))
  /** Goes up whenever the amount is refilled, so the dialog selects it again */
  const [round, setRound] = useState(0)
  const [reference, setReference] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { duePaise } = settle(payablePaise, parts)
  const current: Payment = { method, amountPaise: toPaise(amount), reference: reference.trim() || undefined }
  const free = payablePaise === 0
  const problem = free ? null : paymentProblem(duePaise, current)
  const settles = settle(payablePaise, [...parts, current]).duePaise === 0

  const startPart = (next: Payment[], nextMethod: PaymentMethod) => {
    setParts(next)
    setRound((n) => n + 1)
    setMethod(nextMethod)
    setAmount(rupeesText(settle(payablePaise, next).duePaise))
    setReference("")
    setError(null)
  }
  const accept = async () => {
    if (problem || busy) return
    if (!settles) {
      startPart([...parts, current], method)
      // left empty on purpose: a second Enter must not take the rest the same way without being asked
      return setAmount("")
    }
    setBusy(true)
    try {
      await onSettled(free ? [] : [...parts, current])
    } catch (err) {
      setError(ipcErrorMessage(err))
      setBusy(false)
    }
  }

  /** A barcode went into the fields: drop it and start this part again. */
  const rejectScan = () => {
    if (busy) return
    startPart(parts, method)
    setError("That was a barcode scan, not a payment. Cancel (Esc) to add the item first.")
  }

  return {
    payablePaise, round, rejectScan, parts, method, amount, setAmount, reference, setReference, busy, error, duePaise, current, problem, settles, accept,
    choose: (m: PaymentMethod) => !busy && startPart(parts, m),
    removePart: (index: number) => startPart(parts.filter((_, i) => i !== index), method),
  }
}

export type PaymentDraft = ReturnType<typeof usePaymentDraft>
