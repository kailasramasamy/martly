import { useState } from "react"
import { formatRupees } from "../../shared/billing"
import { discountOn, discountText, parseDiscount, type Discount } from "../../shared/discounts"
import type { CartLine } from "../../shared/types"
import { amountPaise, qtyText } from "../../shared/weight"
import { useScanGuard } from "../hooks/useScanGuard"
import { plainButton, primaryButton, textInput, Window } from "./Window"

interface Props {
  line: CartLine
  onSave: (discount: Discount | null) => void
  onCancel: () => void
}

/** % on the bill screen: off this item, as "10%" or rupees; empty takes it away. Over the limit, paying needs a manager's PIN */
export function DiscountDialog({ line, onSave, onCancel }: Props) {
  const [text, setText] = useState(line.discount ? discountText(line.discount).replace("₹", "") : "")
  const [error, setError] = useState<string | null>(null)
  useScanGuard(true, () => setError("That was a barcode scan, not a discount"))
  const amount = amountPaise(line.product, line.qty)
  const discount = parseDiscount(text)
  const save = () => {
    if (!discount) return setError("Type a % like 10%, or rupees like 15")
    if ("paise" in discount && discount.paise > amount) return setError(`That's more than the item, ₹${formatRupees(amount)}`)
    onSave(discount)
  }
  return (
    <Window title={`Discount on ${line.product.name}`} keys={{ Escape: onCancel }}>
      <form className="space-y-5 p-8" onSubmit={(e) => { e.preventDefault(); save() }}>
        <p className="text-slate-600">{qtyText(line.product, line.qty)} for ₹{formatRupees(amount)}</p>
        <label className="block">
          <span className="text-sm text-slate-500">Off this item: 10% or ₹ (empty: no discount)</span>
          <input autoFocus value={text} maxLength={10} onChange={(e) => { setText(e.target.value); setError(null) }} className={`${textInput} text-2xl font-bold tabular-nums`} />
        </label>
        {discount && !error && <p className="text-emerald-700">₹{formatRupees(discountOn(discount, amount))} off: ₹{formatRupees(amount - discountOn(discount, amount))} to pay</p>}
        {error && <p className="text-red-600">{error}</p>}
        <div className="flex gap-3">
          <button type="button" tabIndex={-1} onClick={onCancel} className={plainButton}>Cancel (Esc)</button>
          <button className={`${primaryButton} flex-1`}>Save (Enter)</button>
        </div>
      </form>
    </Window>
  )
}
