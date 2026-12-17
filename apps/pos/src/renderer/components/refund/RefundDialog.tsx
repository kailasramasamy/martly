import { METHOD_LABEL } from "../../../shared/payments"
import { moneyBack } from "../../../shared/points"
import type { Refund, RefundKind } from "../../../shared/refunds"
import type { SavedBill } from "../../../shared/types"
import { useRefund } from "../../hooks/useRefund"
import { RefundForm } from "./RefundForm"
import { MoneyDone, RefundFrame } from "./RefundFrame"
import { ReturnItems } from "./ReturnItems"
import { SendMoney } from "./SendMoney"

interface Props {
  bill: SavedBill
  kind: RefundKind
  returnDays: number
  onSaved: (refund: Refund) => void
  onClose: () => void
}

/** Returning items from a bill, or cancelling it: choose the items, then method, reason and manager PIN. */
export function RefundDialog({ bill, kind, returnDays, onSaved, onClose }: Props) {
  const draft = useRefund(bill, kind, onSaved)
  const title = kind === "return" ? `Return items from ${bill.invoiceNo}` : `Cancel bill ${bill.invoiceNo}?`
  if (draft.saved) {
    const { number, method } = draft.saved
    const points = draft.saved.pointsBack > 0 ? `, and ${draft.saved.pointsBack} points back to the customer` : ""
    return (
      <RefundFrame title={number ? `Credit note ${number}` : `${bill.invoiceNo} is cancelled`}>
        <MoneyDone label={`${method === "cash" ? "Give back in cash" : `Given back by ${METHOD_LABEL[method]}`}${points}`} paise={moneyBack(draft.saved)} onClose={onClose} />
      </RefundFrame>
    )
  }
  return (
    <RefundFrame title={title} wide={draft.step === "refund"}>
      {draft.step === "items" && <ReturnItems bill={bill} draft={draft} returnDays={returnDays} onClose={onClose} />}
      {draft.step === "refund" && <RefundForm bill={bill} draft={draft} onBack={kind === "return" ? () => draft.goTo("items") : onClose} />}
      {draft.step === "send" && <SendMoney draft={draft} />}
    </RefundFrame>
  )
}
