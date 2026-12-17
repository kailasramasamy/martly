import { useEffect, useState } from "react"
import { parseLastBillNo, type BackupFile, type Restored } from "../../../shared/backup"
import { useAttempt } from "../../hooks/useAttempt"
import { useScanGuard } from "../../hooks/useScanGuard"
import { pos } from "../../lib/api"
import { PinBox } from "../PinBox"
import { plainButton, primaryButton, textInput } from "../Window"

interface Props {
  file: BackupFile
  onRestored: (restored: Restored) => void
  onCancel: () => void
  /** A restore is running: nothing may close or leave this form until it ends */
  onWorking: (working: boolean) => void
}

/** Everything on this counter is replaced by the copy: a manager's PIN, and the last bill number so none is used twice. */
export function RestoreForm({ file, onRestored, onCancel, onWorking }: Props) {
  const { busy, error, setError, attempt } = useAttempt()
  useEffect(() => onWorking(busy), [busy, onWorking])
  const [lastBill, setLastBill] = useState("")
  const [lastNote, setLastNote] = useState("")
  const [pin, setPin] = useState("")
  useScanGuard(true, () => {
    setLastBill("")
    setLastNote("")
    setError("Scan not used. Type the number, then press Enter")
  })
  const submit = () => {
    const [lastBillNo, lastCreditNoteNo] = [lastBill, lastNote].map((t) => (t.trim() === "" ? null : parseLastBillNo(t)))
    if (lastBill.trim() !== "" && lastBillNo === null) return setError("Type the number of the last printed bill, e.g. 31 or C1/2627/000031")
    if (lastNote.trim() !== "" && lastCreditNoteNo === null) return setError("Type the number of the last return slip, e.g. 5 or C1/CN2627/000005")
    if (pin.length < 4) return setError("Type a manager's PIN")
    void attempt(async () => onRestored(await pos.restoreBackup({ name: file.name, lastBillNo, lastCreditNoteNo }, pin)))
  }
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); submit() }} onKeyDown={(e) => { if (e.key === "Enter" && e.repeat) e.preventDefault() }}>
      <p className="rounded-xl bg-amber-50 px-4 py-3 text-amber-900">
        Everything on this counter goes back to <b>{file.day}</b>. Bills made after that copy are not in it. What is here now is saved first, so this can be undone.
      </p>
      <label className="block">
        <span className="text-sm text-slate-500">Number on the last bill printed, if you know it (from the paper roll)</span>
        <input autoFocus inputMode="numeric" value={lastBill} onChange={(e) => { setLastBill(e.target.value); setError(null) }} className={textInput} />
      </label>
      <label className="block">
        <span className="text-sm text-slate-500">Number on the last return slip (credit note), if you know it</span>
        <input inputMode="numeric" value={lastNote} onChange={(e) => { setLastNote(e.target.value); setError(null) }} className={textInput} />
      </label>
      <PinBox label="Manager PIN" value={pin} onChange={(p) => { setPin(p); setError(null) }} />
      {error && <p className="text-red-600">{error}</p>}
      <div className="flex gap-3">
        <button type="button" tabIndex={-1} disabled={busy} onClick={onCancel} className={plainButton}>Back (Esc)</button>
        <button tabIndex={-1} disabled={busy} className={`${primaryButton} flex-1 bg-red-600 hover:bg-red-700`}>{busy ? "Restoring…" : "Restore (Enter)"}</button>
      </div>
    </form>
  )
}
