import { useEffect, useRef, useState, type KeyboardEvent } from "react"
import { buyerProblem, cleanGstin, gstinProblem, stateText, type Buyer } from "../../../shared/gstin"
import { useScanGuard } from "../../hooks/useScanGuard"
import { pos } from "../../lib/api"
import { plainButton, primaryButton, textInput, Window } from "../Window"

interface Props {
  current: Buyer | null
  /** The shop's: without it a bill can't be a tax invoice for a business */
  shopGstin: string
  onDone: (buyer: Buyer | null) => void
  onCancel: () => void
}

/** F4 in payment: a business buyer's GSTIN, name and address for the bill. A GSTIN billed before fills in the rest; an empty one makes it an ordinary bill */
export function BuyerWindow({ current, shopGstin, onDone, onCancel }: Props) {
  const { gstin, setGstin, name, setName, address, setAddress, valid } = useBuyerForm(current)
  const [error, setError] = useState<string | null>(null)
  const nameBox = useRef<HTMLInputElement>(null)
  useScanGuard(true, () => setError("That was a barcode scan, not a GSTIN"))
  const save = () => {
    if (gstin.trim() === "") return onDone(null)
    const buyer = { gstin: cleanGstin(gstin), name, address }
    const problem = buyerProblem(buyer)
    if (problem) setError(problem)
    else onDone(buyer)
  }
  // Enter in the GSTIN box goes on to the name, once the GSTIN is right
  const onGstinKey = (e: KeyboardEvent) => {
    if (e.key !== "Enter" || gstin.trim() === "" || !valid) return
    e.preventDefault()
    nameBox.current?.focus()
  }
  if (!shopGstin) return <NoShopGstin onCancel={onCancel} />
  return (
    <Window title="Business bill" keys={{ Escape: onCancel }}>
      <form className="space-y-4 p-8" onSubmit={(e) => { e.preventDefault(); save() }}>
        <label className="block">
          <span className="text-sm text-slate-500">Buyer's GSTIN (empty: an ordinary bill)</span>
          <input autoFocus value={gstin} maxLength={20} onKeyDown={onGstinKey} onChange={(e) => { setGstin(e.target.value.toUpperCase()); setError(null) }} className={`${textInput} font-mono text-2xl`} />
        </label>
        <p className="text-sm text-slate-600">{valid ? stateText(cleanGstin(gstin)) : gstin.trim() && gstinProblem(gstin)}</p>
        <label className="block">
          <span className="text-sm text-slate-500">Name on the bill</span>
          <input ref={nameBox} value={name} maxLength={80} onChange={(e) => { setName(e.target.value); setError(null) }} className={textInput} />
        </label>
        <label className="block">
          <span className="text-sm text-slate-500">Address (optional)</span>
          <input value={address} maxLength={120} onChange={(e) => setAddress(e.target.value)} className={textInput} />
        </label>
        {error && <p className="text-red-600">{error}</p>}
        <div className="flex gap-3">
          <button type="button" tabIndex={-1} onClick={onCancel} className={plainButton}>Cancel (Esc)</button>
          <button className={`${primaryButton} flex-1`}>{gstin.trim() ? "Use it (Enter)" : "Ordinary bill (Enter)"}</button>
        </div>
      </form>
    </Window>
  )
}

/**
 * The boxes. Each GSTIN that is right is looked up: a buyer billed before fills in the name and address, unless the
 * cashier typed a name for this GSTIN; one filled in for another GSTIN is cleared, so it can't go out under the wrong one.
 */
function useBuyerForm(current: Buyer | null) {
  const [gstin, setGstin] = useState(current?.gstin ?? "")
  const [name, setTypedName] = useState(current?.name ?? "")
  const [address, setAddress] = useState(current?.address ?? "")
  /** The GSTIN the name and address came from, when they weren't typed */
  const filledFor = useRef<string | null>(current?.gstin ?? null)
  const typed = useRef(false)
  const clean = cleanGstin(gstin)
  const valid = gstinProblem(clean) === null
  useEffect(() => {
    if (filledFor.current !== null && filledFor.current !== clean) {
      filledFor.current = null
      setTypedName("")
      setAddress("")
    }
    if (!valid || typed.current || filledFor.current === clean) return
    let latest = true
    void pos.findBuyer(clean).then((found) => {
      if (!latest || !found || typed.current) return
      filledFor.current = clean
      setTypedName(found.name)
      setAddress(found.address)
    })
    return () => void (latest = false)
  }, [clean, valid])
  const setName = (text: string) => {
    typed.current = text !== ""
    setTypedName(text)
  }
  return { gstin, setGstin, name, setName, address, setAddress, valid }
}

function NoShopGstin({ onCancel }: { onCancel: () => void }) {
  return (
    <Window title="Business bill" keys={{ Escape: onCancel, Enter: onCancel }}>
      <div className="space-y-5 p-8">
        <p>A business bill needs the shop's GSTIN. A manager can set it in Settings (F11), Store.</p>
        <button autoFocus onClick={onCancel} className={`${primaryButton} w-full`}>Back (Esc)</button>
      </div>
    </Window>
  )
}
