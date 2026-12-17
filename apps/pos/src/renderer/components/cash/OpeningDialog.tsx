import { useState } from "react"
import { formatRupees } from "../../../shared/billing"
import { parseCash } from "../../../shared/cash"
import type { Staff } from "../../../shared/staff"
import { useAttempt } from "../../hooks/useAttempt"
import { useScanGuard } from "../../hooks/useScanGuard"
import { pos } from "../../lib/api"
import { plainButton, primaryButton, textInput, Window } from "../Window"

interface Props {
  staff: Staff
  onDone: () => Promise<void>
  onOpenDrawer: () => Promise<void>
  onSwitch: () => void
  onSettings: () => void
  onSales: () => void
}

/** Before the first bill of a shift: the cash that is in the drawer already. */
export function OpeningDialog({ staff, onDone, onOpenDrawer, onSwitch, onSettings, onSales }: Props) {
  const [text, setText] = useState("")
  const { busy, error, setError, attempt } = useAttempt()
  useScanGuard(true, () => { setText(""); setError("That was a barcode scan. Enter the opening cash first.") })
  const paise = parseCash(text)
  const submit = async () => {
    if (paise !== null && (await attempt(() => pos.startShift(paise)))) await onDone()
  }
  const openDrawer = () => void attempt(onOpenDrawer)
  const isManager = staff.role === "manager"
  return (
    <Window title={`Start ${staff.name}'s shift`} solid width="w-[720px]" keys={{ F7: onSwitch, F9: openDrawer, ...(isManager ? { F6: onSales, F11: onSettings } : {}) }}>
      <form className="space-y-6 p-8" onSubmit={(e) => { e.preventDefault(); void submit() }}>
        <label className="block">
          <span className="text-slate-600">Cash in the drawer now (₹), for change. Enter 0 if it's empty.</span>
          <input autoFocus inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} className={`${textInput} text-3xl font-bold tabular-nums`} />
        </label>
        {text !== "" && paise === null && <p className="text-red-600">Enter an amount, such as 1500</p>}
        {error && <p className="text-red-600">{error}</p>}
        <button tabIndex={-1} disabled={busy || paise === null} className={`${primaryButton} w-full`}>{paise === null ? "Start shift" : `Start with ₹${formatRupees(paise)}`} (Enter)</button>
        <div className="flex gap-3 text-sm">
          <button type="button" tabIndex={-1} onClick={onSwitch} className={`${plainButton} flex-1 whitespace-nowrap`}>Switch cashier (F7)</button>
          <button type="button" tabIndex={-1} onClick={openDrawer} className={`${plainButton} flex-1 whitespace-nowrap`}>Open drawer (F9)</button>
          {isManager && <button type="button" tabIndex={-1} onClick={onSales} className={`${plainButton} flex-1 whitespace-nowrap`}>Sales (F6)</button>}
          {isManager && <button type="button" tabIndex={-1} onClick={onSettings} className={`${plainButton} flex-1 whitespace-nowrap`}>Settings (F11)</button>}
        </div>
      </form>
    </Window>
  )
}
