import { useState } from "react"
import { formatRupees } from "../../../shared/billing"
import { mostPoints, POINT_PAISE, spendProblem, type PointsRules } from "../../../shared/points"
import { useScanGuard } from "../../hooks/useScanGuard"
import { plainButton, primaryButton, textInput, Window } from "../Window"

interface Props {
  balance: number
  payablePaise: number
  current: number
  rules: PointsRules
  onDone: (points: number) => void
  onCancel: () => void
}

/** F2 in payment: points the customer spends, 1 point = ₹1; starts at the most the bill can take */
export function PointsWindow({ balance, payablePaise, current, rules, onDone, onCancel }: Props) {
  const most = mostPoints(balance, payablePaise, rules)
  const [text, setText] = useState(String(current || most))
  const [error, setError] = useState<string | null>(null)
  useScanGuard(true, () => setError("That was a barcode scan, not points"))
  const points = text.trim() === "" ? 0 : Number(text)
  const save = () => {
    const problem = spendProblem(points, balance, payablePaise, rules)
    if (problem) return setError(problem)
    onDone(points)
  }
  return (
    <Window title="Pay with points" keys={{ Escape: onCancel }}>
      <form className="space-y-4 p-8" onSubmit={(e) => { e.preventDefault(); save() }}>
        <p className="text-slate-600">The customer has <b>{balance}</b> points. This bill can take up to <b>{most}</b> (at least {rules.minSpend}).</p>
        <label className="block">
          <span className="text-sm text-slate-500">Points to spend (empty: none)</span>
          <input autoFocus inputMode="numeric" value={text} maxLength={7} onFocus={(e) => e.target.select()} onChange={(e) => { setText(e.target.value); setError(null) }}
            className={`${textInput} text-2xl font-bold tabular-nums`} />
        </label>
        {Number.isInteger(points) && points > 0 && <p className="text-emerald-700">₹{formatRupees(points * POINT_PAISE)} off what is paid in money</p>}
        {error && <p className="text-red-600">{error}</p>}
        <div className="flex gap-3">
          <button type="button" tabIndex={-1} onClick={onCancel} className={plainButton}>Cancel (Esc)</button>
          <button className={`${primaryButton} flex-1`}>Use them (Enter)</button>
        </div>
      </form>
    </Window>
  )
}
