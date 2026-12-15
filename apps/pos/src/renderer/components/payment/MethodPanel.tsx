import { formatRupees } from "../../../shared/billing"
import { isUpiId, upiLink } from "../../../shared/payments"
import type { StoreInfo } from "../../../shared/types"
import type { PaymentDraft } from "./usePaymentDraft"
import { UpiQr } from "./UpiQr"

const NOTES = [100, 200, 500, 2000]

/** What goes under the amount: notes and change for cash, the QR for UPI, a reminder for card. */
export function MethodPanel({ draft, store }: { draft: PaymentDraft; store: StoreInfo }) {
  const { method, current, duePaise, problem } = draft
  if (method === "cash") {
    const change = problem ? null : Math.max(0, current.amountPaise - duePaise)
    return (
      <>
        <div className="grid grid-cols-4 gap-2">
          {NOTES.map((n) => (
            <button key={n} type="button" tabIndex={-1} onClick={() => draft.setAmount(String(n))} className="rounded-lg bg-slate-100 py-2 font-semibold hover:bg-slate-200">
              ₹{n}
            </button>
          ))}
        </div>
        <div className="flex justify-between rounded-xl bg-emerald-50 px-4 py-3 text-lg">
          <span>Change to return</span>
          <span className="font-bold tabular-nums">{change === null ? "—" : `₹${formatRupees(change)}`}</span>
        </div>
      </>
    )
  }
  const amount = `₹${formatRupees(current.amountPaise)}`
  if (method === "card") return <Hint>Charge {amount} on the card machine. Press Enter once it prints the approval slip.</Hint>
  if (!isUpiId(store.upiId)) return <Hint>No UPI ID in Settings (F11), so no QR here. The customer pays {amount} to the shop's QR sticker.</Hint>
  // no QR for an amount that can't be taken: the customer must never pay a wrong figure
  if (problem) return <Hint>The QR appears once the amount is right.</Hint>
  return (
    <div className="flex items-center gap-4">
      <UpiQr link={upiLink(store.upiId, store.name, current.amountPaise)} />
      <Hint>
        Customer scans and pays <b>{amount}</b> to {store.name}. Press Enter only after they show the payment{" "}
        <b>success screen with {amount}</b>.
      </Hint>
    </div>
  )
}

function Hint({ children }: { children: React.ReactNode }) {
  return <p className="rounded-xl bg-sky-50 px-4 py-3 text-sky-900">{children}</p>
}
