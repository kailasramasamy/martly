import type { RefundDraft } from "../../hooks/useRefund"
import { MoveMoney } from "./MoveMoney"

/** UPI and card refunds: approved, so now the cashier sends the money, then confirms. */
export function SendMoney({ draft: { approval, totals, sent, notSent } }: { draft: RefundDraft }) {
  return (
    <MoveMoney approval={approval} paise={totals.payablePaise} onDone={sent} onNotDone={notSent}
      instruction={approval.method === "upi" ? "Now send this from the shop's UPI app" : "Now refund this on the card machine"}
      note="If it can't be sent, go back and give cash." doneLabel="Money sent" notDoneLabel="Not sent, go back" />
  )
}
