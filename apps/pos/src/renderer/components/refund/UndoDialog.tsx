import { useState } from "react"
import { METHOD_LABEL, type PaymentMethod } from "../../../shared/payments"
import { moneyBack } from "../../../shared/points"
import type { Refund } from "../../../shared/refunds"
import type { SavedBill } from "../../../shared/types"
import { useApproval } from "../../hooks/useApproval"
import { pos } from "../../lib/api"
import { ApprovalForm } from "./ApprovalForm"
import { MoveMoney } from "./MoveMoney"
import { MoneyDone, RefundFrame } from "./RefundFrame"

interface Props {
  bill: SavedBill
  refund: Refund
  onSaved: (refund: Refund) => void
  onClose: () => void
}

const TAKE: Record<PaymentMethod, string> = {
  cash: "Now take this in cash from the customer",
  upi: "Now take this by UPI, and check that it has arrived",
  card: "Now take this on the card machine",
}

/** Undoes a return made by mistake (F4 in Past bills): the customer gives the money back and keeps the items. */
export function UndoDialog({ bill, refund, onSaved, onClose }: Props) {
  const approval = useApproval("undo", refund.method)
  const [step, setStep] = useState<"approve" | "take" | "done">("approve")
  const { method, reason, pin, attempt } = approval
  const paise = moneyBack(refund)
  const approve = async () => {
    if (!pin) return
    const ok = await attempt(() => pos.approveMoney({ action: "undo", input: { saleId: bill.id, refundId: refund.id, method, reason } }, pin))
    if (ok) setStep("take")
    else approval.setPin("")
  }
  const taken = () => void attempt(async () => {
    onSaved(await pos.confirmMoney())
    setStep("done")
  })
  const notTaken = () => void attempt(pos.dropMoney).then((ok) => ok && onClose())
  return (
    <RefundFrame title={step === "done" ? `Credit note ${refund.number} is cancelled` : `Undo return ${refund.number}?`} wide={step === "approve"}>
      {step === "approve" && (
        <ApprovalForm approval={approval} bill={bill} lines={refund.lines} amountLabel="Take back from the customer" paise={paise} hint="Don't take the money yet. The PIN is checked first."
          submitLabel="Check PIN (Enter)" onSubmit={approve} onBack={onClose} />
      )}
      {step === "take" && (
        <MoveMoney approval={approval} instruction={TAKE[method]} paise={paise} onDone={taken} onNotDone={notTaken}
          note="If the customer can't give it back, the return stays as it is." doneLabel="Money taken" notDoneLabel="Not taken, keep the return" />
      )}
      {step === "done" && <MoneyDone label={`Taken back by ${METHOD_LABEL[method]}`} paise={paise} onClose={onClose} />}
    </RefundFrame>
  )
}
