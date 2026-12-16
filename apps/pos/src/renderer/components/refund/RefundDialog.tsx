import { METHOD_LABEL } from "../../../shared/payments"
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
    const { number, method, totals } = draft.saved
    return (
      <RefundFrame title={number ? `Credit note ${number}` : `${bill.invoiceNo} is cancelled`}>
        <MoneyDone label={method === "cash" ? "Give back in cash" : `Given back by ${METHOD_LABEL[method]}`} paise={totals.payablePaise} onClose={onClose} />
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
