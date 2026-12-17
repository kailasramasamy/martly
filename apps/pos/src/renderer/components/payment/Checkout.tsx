import { useMemo, useRef, useState } from "react"
import { billTotals, formatRupees } from "../../../shared/billing"
import { applyDiscounts, discountOn, discountText, isNoDiscount, isOverLimit, parseDiscount, type Discount } from "../../../shared/discounts"
import type { Payment } from "../../../shared/payments"
import type { CartLine, CheckoutExtras, StoreInfo } from "../../../shared/types"
import { useAttempt } from "../../hooks/useAttempt"
import { useScanGuard } from "../../hooks/useScanGuard"
import { pos } from "../../lib/api"
import { PinBox } from "../PinBox"
import { plainButton, primaryButton, textInput, Window } from "../Window"
import { BuyerWindow } from "./BuyerWindow"
import { PaymentDialog } from "./PaymentDialog"

interface Props {
  lines: CartLine[]
  store: StoreInfo
  isManager: boolean
  onConfirm: (payments: Payment[], extras: CheckoutExtras) => Promise<void>
  onCancel: () => void
}

/** Payment, with F8 a discount on the whole bill (a cashier's over the limit needs a manager's PIN) and F4 a business buyer */
export function Checkout({ lines, store, isManager, onConfirm, onCancel }: Props) {
  const [extras, setExtras] = useState<CheckoutExtras>({ billDiscount: null, pin: "", buyer: null })
  const [open, setOpen] = useState<"discount" | "buyer" | null>(null)
  /** A new payment window after each change: the amount due may be a new one */
  const [turn, setTurn] = useState(0)
  const priced = useMemo(() => applyDiscounts(lines, extras.billDiscount), [lines, extras.billDiscount])
  const totals = billTotals(priced)
  const needsPin = !isManager && isOverLimit(priced, store.discountLimitPct) && extras.pin === ""
  const done = (change: Partial<CheckoutExtras>) => {
    setExtras((now) => ({ ...now, ...change }))
    setOpen(null)
    setTurn((t) => t + 1)
  }
  return (
    <>
      <PaymentDialog key={turn} payablePaise={totals.payablePaise} discountPaise={totals.discountPaise} buyer={extras.buyer} store={store}
        warning={needsPin ? `Discount over ${store.discountLimitPct}% of the bill: F8 for a manager's PIN` : null}
        onDiscount={open ? null : () => setOpen("discount")} onBuyer={open ? null : () => setOpen("buyer")}
        onConfirm={(payments) => onConfirm(payments, extras)} onCancel={onCancel} />
      {open === "discount" && <BillDiscount lines={lines} current={extras.billDiscount} limitPct={store.discountLimitPct} isManager={isManager}
        onDone={(d, pin) => done({ billDiscount: isNoDiscount(d) ? null : d, pin })} onCancel={() => done({})} />}
      {open === "buyer" && <BuyerWindow current={extras.buyer} shopGstin={store.gstin} onDone={(buyer) => done({ buyer })} onCancel={() => done({})} />}
    </>
  )
}

interface BillDiscountProps {
  lines: CartLine[]
  current: Discount | null
  limitPct: number
  isManager: boolean
  onDone: (discount: Discount | null, pin: string) => void
  onCancel: () => void
}

function BillDiscount({ lines, current, limitPct, isManager, onDone, onCancel }: BillDiscountProps) {
  const [text, setText] = useState(current ? discountText(current).replace("₹", "") : "")
  const [pin, setPin] = useState("")
  const pinBox = useRef<HTMLInputElement>(null)
  const { busy, error, setError, attempt } = useAttempt()
  useScanGuard(true, () => setError("That was a barcode scan, not a discount"))
  const discount = parseDiscount(text)
  const before = billTotals(applyDiscounts(lines, null)).grossPaise
  const over = discount !== null && !isManager && isOverLimit(applyDiscounts(lines, discount), limitPct)
  const save = () => {
    if (!discount) return setError("Type a % like 5%, or rupees like 20")
    if (over && pin === "") {
      setError("A manager's PIN, for this much")
      return pinBox.current?.focus()
    }
    if (!over) return onDone(discount, "")
    void attempt(async () => {
      await pos.checkManagerPin(pin)
      onDone(discount, pin)
    }).then((ok) => {
      if (ok) return
      setPin("")
      pinBox.current?.focus()
    })
  }
  return (
    <Window title="Discount on the bill" keys={{ Escape: onCancel }}>
      <form className="space-y-5 p-8" onSubmit={(e) => { e.preventDefault(); save() }}>
        <label className="block">
          <span className="text-sm text-slate-500">Off ₹{formatRupees(before)}: 5% or ₹ (empty: no discount)</span>
          <input autoFocus value={text} maxLength={10} onChange={(e) => { setText(e.target.value); setPin(""); setError(null) }} className={`${textInput} text-2xl font-bold tabular-nums`} />
        </label>
        {discount && <p className="text-emerald-700">₹{formatRupees(discountOn(discount, before))} off the bill, shared over its items</p>}
        {over && <PinBox ref={pinBox} label={`Over ${limitPct}% of the bill: a manager's PIN`} value={pin} onChange={setPin} />}
        {error && <p className="text-red-600">{error}</p>}
        <div className="flex gap-3">
          <button type="button" tabIndex={-1} onClick={onCancel} className={plainButton}>Cancel (Esc)</button>
          <button disabled={busy} className={`${primaryButton} flex-1`}>Use it (Enter)</button>
        </div>
      </form>
    </Window>
  )
}
