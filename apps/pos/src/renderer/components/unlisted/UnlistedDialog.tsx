import { useRef, useState, type KeyboardEvent } from "react"
import { formatRupees } from "../../../shared/billing"
import { parseCash } from "../../../shared/cash"
import type { Product } from "../../../shared/types"
import { DEFAULT_NAME, DEFAULT_RATE, GST_RATES, MAX_NAME, needsApproval, PRICE_LIMIT_PAISE, type MissedScan } from "../../../shared/unlisted"
import { useAttempt } from "../../hooks/useAttempt"
import { useScanGuard } from "../../hooks/useScanGuard"
import { pos } from "../../lib/api"
import { PinBox } from "../PinBox"
import { plainButton, primaryButton, textInput, Window } from "../Window"

interface Props {
  missed: MissedScan
  onAdded: (product: Product) => void
  onClose: () => void
}

/** What is typed about the item, and saving it. */
function useUnlistedForm(missed: MissedScan, onAdded: Props["onAdded"]) {
  const { busy, error, setError, attempt } = useAttempt()
  const [price, setPrice] = useState("")
  const [name, setName] = useState("")
  const [gstRate, setGstRate] = useState(DEFAULT_RATE)
  const [pin, setPin] = useState("")
  useScanGuard(true, (code) => {
    // the scan typed its digits into whichever box has focus
    const without = (text: string) => (text.endsWith(code) ? text.slice(0, -code.length) : text)
    setPrice("")
    setName(without)
    setPin("")
    setError("Scan not added. Finish this item first, then scan again")
  })
  const pricePaise = parseCash(price)
  const needsManager = pricePaise !== null && needsApproval(pricePaise)
  const hasPrice = pricePaise !== null && pricePaise > 0
  const pinBox = useRef<HTMLInputElement>(null)
  const save = () => void attempt(async () => {
    if (!hasPrice) throw new Error("Enter the price")
    if (needsManager && pin === "") return pinBox.current?.focus()
    onAdded(await pos.addUnlisted({ barcode: missed.barcode, name, pricePaise, gstRate }, pin))
  }).then((ok) => ok || setPin(""))
  return { busy, error, setError, price, setPrice, name, setName, gstRate, setGstRate, pin, setPin, pinBox, pricePaise: hasPrice ? pricePaise : null, needsManager, save }
}

/** Bills an item that isn't in the list: its price, then Enter. The name is optional, ↑ ↓ choose the GST rate. */
export function UnlistedDialog({ missed, onAdded, onClose }: Props) {
  const form = useUnlistedForm(missed, onAdded)
  const { busy, error, setError, price, setPrice, name, setName, gstRate, setGstRate, pricePaise, save } = form
  /** Not while it is being saved: it would be billed after all */
  const cancel = () => {
    if (!busy) onClose()
  }
  const onKeyDown = (e: KeyboardEvent) => {
    const step = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0
    if (step !== 0) setGstRate(GST_RATES[(GST_RATES.indexOf(gstRate) + step + GST_RATES.length) % GST_RATES.length])
    else if (e.key !== "Enter" || !e.repeat) return
    e.preventDefault()
  }
  return (
    <Window title="Not in the list: type its price" keys={{ Escape: cancel }}>
      <form className="space-y-5 overflow-y-auto p-8" onKeyDown={onKeyDown} onSubmit={(e) => { e.preventDefault(); save() }}>
        <p className="text-slate-600">Barcode <b className="font-mono text-slate-900">{missed.barcode}</b>{missed.qty > 1 && `, quantity ${missed.qty}`}</p>
        <label className="block">
          <span className="text-sm text-slate-500">Price of one (₹), with GST, as printed on the pack</span>
          <input autoFocus inputMode="decimal" value={price} onChange={(e) => { setPrice(e.target.value); setError(null) }} className={`${textInput} text-2xl font-bold tabular-nums`} />
        </label>
        <label className="block">
          <span className="text-sm text-slate-500">Name (optional, Tab)</span>
          <input value={name} maxLength={MAX_NAME} placeholder={DEFAULT_NAME} onChange={(e) => setName(e.target.value)} className={textInput} />
        </label>
        <RateChoice rate={gstRate} onChoose={setGstRate} />
        {form.needsManager && <PinBox ref={form.pinBox} label={`Over ₹${PRICE_LIMIT_PAISE / 100}: manager's PIN`} value={form.pin} onChange={form.setPin} />}
        {error && <p className="text-red-600">{error}</p>}
        <div className="flex gap-3">
          <button type="button" tabIndex={-1} disabled={busy} onClick={cancel} className={plainButton}>Cancel (Esc)</button>
          <button tabIndex={-1} disabled={busy} className={`${primaryButton} flex-1`}>Add to bill{pricePaise !== null ? ` ₹${formatRupees(pricePaise * missed.qty)}` : ""} (Enter)</button>
        </div>
      </form>
    </Window>
  )
}

function RateChoice({ rate, onChoose }: { rate: number; onChoose: (rate: number) => void }) {
  return (
    <div>
      <div className="mb-1 text-sm text-slate-500">GST rate, for the tax split only (↑ ↓)</div>
      <div className="flex gap-2">
        {GST_RATES.map((r) => (
          <button key={r} type="button" tabIndex={-1} onClick={() => onChoose(r)} className={`flex-1 rounded-lg border px-3 py-2 ${r === rate ? "border-brand bg-brand/5 font-semibold text-brand" : "border-slate-200 text-slate-600"}`}>{r}%</button>
        ))}
      </div>
    </div>
  )
}
