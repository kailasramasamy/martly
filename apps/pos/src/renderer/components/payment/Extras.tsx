import type { ReactNode } from "react"
import { formatRupees } from "../../../shared/billing"
import type { Customer } from "../../../shared/customers"
import type { Buyer } from "../../../shared/gstin"
import { POINT_PAISE } from "../../../shared/points"

interface Props {
  discountPaise: number
  customer: Customer | null
  /** The customer's balance; null without a customer or with points off */
  balance: number | null
  points: number
  buyer: Buyer | null
  /** Before anything is paid, the keys that change them */
  canChange: boolean
}

/** Above the amounts in payment: the discount, the customer and their points, and the business buyer */
export function Extras({ discountPaise, customer, balance, points, buyer, canChange }: Props) {
  return (
    <div className="space-y-1 text-sm text-slate-500">
      <Line keyHint={canChange && "Discount on the bill (F8)"}>
        {discountPaise > 0 && <span className="font-semibold text-emerald-700">Discount ₹{formatRupees(discountPaise)} taken off</span>}
      </Line>
      <Line keyHint={canChange && "Customer's phone (F3)"}>
        {customer && <span className="font-semibold text-slate-800">Customer: {customer.name || "phone"} {customer.phone}</span>}
      </Line>
      {balance !== null && (
        <Line keyHint={canChange && balance > 0 && "Pay with points (F2)"}>
          {points > 0
            ? <span className="font-semibold text-emerald-700">{points} points pay ₹{formatRupees(points * POINT_PAISE)} · {balance - points} left</span>
            : <span>{balance} points</span>}
        </Line>
      )}
      <Line keyHint={canChange && "Business bill (F4)"}>
        {buyer && <span className="font-semibold text-slate-800">Business bill: {buyer.name}, {buyer.gstin}</span>}
      </Line>
    </div>
  )
}

function Line({ keyHint, children }: { keyHint: string | false; children: ReactNode }) {
  return (
    <p className="flex justify-between">
      {children || <span />}
      {keyHint && <span>{keyHint}</span>}
    </p>
  )
}
