import { useState } from "react"
import { refundTotals, returnedQty, type Refund, type RefundInput, type RefundKind } from "../../shared/refunds"
import { POINT_PAISE, pointsBack } from "../../shared/points"
import type { SavedBill } from "../../shared/types"
import { pos } from "../lib/api"
import { useApproval } from "./useApproval"

/** A refund being entered: which items (not for a cancelled bill), then how, why and the manager PIN. */
export function useRefund(bill: SavedBill, kind: RefundKind, onSaved: (refund: Refund) => void) {
  const before = returnedQty(bill)
  const left = bill.lines.map((line, i) => line.qty - before[i])
  const [qty, setQty] = useState(() => (kind === "cancel" ? left : left.map(() => 0)))
  const [step, setStep] = useState<"items" | "refund" | "send">(kind === "cancel" ? "refund" : "items")
  // money goes back the way it came; for a split bill cash is the simplest
  const approval = useApproval(kind, bill.methods.length === 1 ? bill.methods[0] : "cash")
  const { method, reason, pin, attempt } = approval
  const [saved, setSaved] = useState<Refund | null>(null)

  const change = (line: number, to: number) => setQty((now) => now.map((q, i) => (i === line ? Math.max(0, Math.min(left[i], to)) : q)))
  const totals = refundTotals(bill.lines, before, qty)
  /** Paid in points goes back as points; the rest is money */
  const points = pointsBack(bill, totals.payablePaise, kind)
  const moneyPaise = totals.payablePaise - points * POINT_PAISE
  const lines = qty.map((q, i) => ({ lineNo: i + 1, qty: q })).filter((l) => l.qty > 0)
  const input: RefundInput = { saleId: bill.id, kind, method, reason, lines }
  const save = (request: () => Promise<Refund>) => attempt(async () => {
    const refund = await request()
    setSaved(refund)
    onSaved(refund)
  })
  /** Cash is saved at once. UPI and card money is sent by hand, so first make sure the refund will be accepted. */
  const submit = async () => {
    if (!pin) return
    const sendFirst = method !== "cash" && moneyPaise > 0
    const ok = await (sendFirst ? attempt(async () => { await pos.approveMoney({ action: "refund", input }, pin); setStep("send") }) : save(() => pos.refund(input, pin)))
    if (!ok) approval.setPin("")
  }
  const goTo = (to: "items" | "refund") => {
    approval.reset()
    setStep(to)
  }
  const sent = () => void save(pos.confirmMoney)
  const notSent = () => void attempt(pos.dropMoney).then((ok) => ok && goTo("refund"))
  return { approval, before, left, qty, setQty, change, lines, step, goTo, saved, submit, sent, notSent, all: () => setQty(left), totals, points, moneyPaise }
}

export type RefundDraft = ReturnType<typeof useRefund>
