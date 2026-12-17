import type { PaymentMethod } from "../../../shared/payments"
import type { SavedBill } from "../../../shared/types"
import type { RefundDraft } from "../../hooks/useRefund"
import { ApprovalForm } from "./ApprovalForm"

const HINTS: Record<PaymentMethod, string> = {
  cash: "The drawer opens when you confirm.",
  upi: "Don't send the money yet. The PIN is checked first.",
  card: "Don't refund on the card machine yet. The PIN is checked first.",
}

/** The manager's approval of a return or a cancelled bill */
export function RefundForm({ bill, draft, onBack }: { bill: SavedBill; draft: RefundDraft; onBack: () => void }) {
  const { approval, lines, totals, points, moneyPaise, submit } = draft
  const label = approval.method !== "cash" ? "Check PIN, then send (Enter)" : approval.kind === "return" ? "Return and refund (Enter)" : "Cancel bill and refund (Enter)"
  return (
    <ApprovalForm approval={approval} bill={bill} lines={lines} paise={moneyPaise} hint={HINTS[approval.method]} submitLabel={label} onSubmit={submit} onBack={onBack}
      amountLabel={`${totals.itemCount} ${totals.itemCount === 1 ? "item" : "items"}, money to give back${points > 0 ? `, and ${points} points` : ""}`} />
  )
}
