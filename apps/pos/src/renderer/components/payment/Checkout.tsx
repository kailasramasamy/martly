import { useEffect, useMemo, useState } from "react"
import { billTotals } from "../../../shared/billing"
import { applyDiscounts, isNoDiscount, isOverLimit } from "../../../shared/discounts"
import type { Payment } from "../../../shared/payments"
import { POINT_PAISE, pointsRules } from "../../../shared/points"
import type { CartLine, CheckoutExtras, StoreInfo } from "../../../shared/types"
import { pos } from "../../lib/api"
import { BillDiscount } from "./BillDiscount"
import { BuyerWindow } from "./BuyerWindow"
import { CustomerWindow } from "./CustomerWindow"
import { Extras } from "./Extras"
import { PaymentDialog } from "./PaymentDialog"
import { PointsWindow } from "./PointsWindow"

interface Props {
  lines: CartLine[]
  store: StoreInfo
  isManager: boolean
  onConfirm: (payments: Payment[], extras: CheckoutExtras) => Promise<void>
  onCancel: () => void
}

type Open = "discount" | "buyer" | "customer" | "points" | null

/**
 * Payment, and before anything is paid: F8 a discount on the whole bill (a cashier's over the limit needs a manager's PIN),
 * F3 the customer's phone, F2 their points and F4 a business buyer
 */
export function Checkout({ lines, store, isManager, onConfirm, onCancel }: Props) {
  const [extras, setExtras] = useState<CheckoutExtras>({ billDiscount: null, pin: "", buyer: null, customer: null, points: 0 })
  /** Asking for the phone on every bill: payment starts with it, and Enter on an empty box skips it */
  const [open, setOpen] = useState<Open>(store.askPhone ? "customer" : null)
  /** A new payment window after each change: the amount due may be a new one. Hidden while the phone is asked, so it can't take the keys */
  const [turn, setTurn] = useState(0)
  const balance = useBalance(store.pointsOn ? extras.customer?.phone : undefined)
  const priced = useMemo(() => applyDiscounts(lines, extras.billDiscount), [lines, extras.billDiscount])
  const totals = billTotals(priced)
  const needsPin = !isManager && isOverLimit(priced, store.discountLimitPct) && extras.pin === ""
  // another customer or a new total: the points are chosen again
  const done = (change: Partial<CheckoutExtras>) => {
    setExtras((now) => ({ ...now, ...("points" in change ? {} : { points: 0 }), ...change }))
    setOpen(null)
    setTurn((t) => t + 1)
  }
  const cancel = () => done({ points: extras.points })
  const keys = open ? null : { F2: () => balance && setOpen("points"), F3: () => setOpen("customer"), F4: () => setOpen("buyer"), F8: () => setOpen("discount") }
  return (
    <>
      {open !== "customer" && <PaymentDialog key={turn} payablePaise={totals.payablePaise - extras.points * POINT_PAISE} store={store}
        warning={needsPin ? `Discount over ${store.discountLimitPct}% of the bill: F8 for a manager's PIN` : null} extraKeys={keys}
        extras={(canChange) => <Extras discountPaise={totals.discountPaise} customer={extras.customer} balance={balance} points={extras.points} buyer={extras.buyer} canChange={canChange} />}
        onConfirm={(payments) => onConfirm(payments, extras)} onCancel={onCancel} />}
      {open === "discount" && <BillDiscount lines={lines} current={extras.billDiscount} limitPct={store.discountLimitPct} isManager={isManager}
        onDone={(d, pin) => done({ billDiscount: isNoDiscount(d) ? null : d, pin })} onCancel={cancel} />}
      {open === "customer" && <CustomerWindow current={extras.customer} onDone={(customer) => done({ customer })} onCancel={cancel} />}
      {open === "points" && balance !== null && <PointsWindow balance={balance} payablePaise={totals.payablePaise} current={extras.points} rules={pointsRules(store)}
        onDone={(points) => done({ points })} onCancel={cancel} />}
      {open === "buyer" && <BuyerWindow current={extras.buyer} shopGstin={store.gstin} onDone={(buyer) => done({ buyer, points: extras.points })} onCancel={cancel} />}
    </>
  )
}

/** The customer's points on this counter; null without one */
function useBalance(phone: string | undefined): number | null {
  const [balance, setBalance] = useState<{ phone: string; points: number } | null>(null)
  useEffect(() => {
    if (!phone) return
    let latest = true
    void pos.customerPoints(phone).then((points) => latest && setBalance({ phone, points }))
    return () => void (latest = false)
  }, [phone])
  return phone && balance?.phone === phone ? balance.points : null
}
