import { useState, type KeyboardEvent } from "react"
import { formatRupees } from "../../../shared/billing"
import { countTotal, NOTES, parseCash, type CashCount } from "../../../shared/cash"
import { useScanGuard } from "../../hooks/useScanGuard"
import { useSettled } from "../../hooks/useSettled"
import { plainButton, primaryButton } from "../Window"

/** What is typed in each box: a number of notes by note, and the coins as an amount */
export type CountText = Record<number | "coins", string>
export const EMPTY_COUNT: CountText = { coins: "" }

/** Null while a box has something that isn't a count */
function readCount(text: CountText): CashCount | null {
  const coinsPaise = text.coins ? parseCash(text.coins) : 0
  if (coinsPaise === null || NOTES.some((n) => !/^\d{0,5}$/.test(text[n] ?? ""))) return null
  return { notes: Object.fromEntries(NOTES.map((n) => [n, Number(text[n] ?? "")])), coinsPaise }
}

/** Enter and the arrows go from box to box; Enter in the last one finishes. */
function moveBetweenBoxes(e: KeyboardEvent<HTMLFormElement>): void {
  if (!["Enter", "ArrowDown", "ArrowUp"].includes(e.key)) return
  const boxes = [...e.currentTarget.querySelectorAll("input")]
  const next = boxes.indexOf(e.target as HTMLInputElement) + (e.key === "ArrowUp" ? -1 : 1)
  if (e.key === "Enter" && next === boxes.length) return
  e.preventDefault()
  boxes[next]?.select()
}

interface Props {
  text: CountText
  onText: (text: CountText) => void
  busy: boolean
  error: string | null
  cancelLabel: string
  onCancel: () => void
  onOpenDrawer: () => void
  onCount: (count: CashCount) => void
}

export function CountForm({ text, onText, busy, error, cancelLabel, onCancel, onOpenDrawer, onCount }: Props) {
  const isSettled = useSettled()
  const [scanned, setScanned] = useState(false)
  useScanGuard(true, (code) => {
    const box = document.activeElement
    setScanned(true)
    if (box instanceof HTMLInputElement) onText({ ...text, [box.name]: box.value.endsWith(code) ? box.value.slice(0, -code.length) : "" })
  })
  const count = readCount(text)
  const box = (key: number | "coins", label: string, paise: number) => (
    <label key={key} className="grid grid-cols-[1fr_140px_1fr] items-center gap-4">
      <span className="text-right text-lg font-semibold tabular-nums">{label}</span>
      <input name={String(key)} onFocus={(e) => e.target.select()} autoFocus={key === NOTES[0]} inputMode="decimal" value={text[key] ?? ""} onChange={(e) => { setScanned(false); onText({ ...text, [key]: e.target.value.trim() }) }}
        className="rounded-lg border-2 border-slate-200 px-3 py-1.5 text-center text-xl tabular-nums outline-none focus:border-brand" />
      <span className="tabular-nums text-slate-500">{paise > 0 && `₹${formatRupees(paise)}`}</span>
    </label>
  )
  return (
    <form className="space-y-5 overflow-y-auto px-8 py-6" onKeyDown={(e) => (e.key === "Enter" && !isSettled(e) ? e.preventDefault() : moveBetweenBoxes(e))} onSubmit={(e) => { e.preventDefault(); if (count) onCount(count) }}>
      <p className="text-slate-600">Count everything in the drawer, opening cash included. Enter goes to the next box.</p>
      <div className="space-y-2">
        {NOTES.map((n) => box(n, `₹${n} ×`, (count?.notes[n] ?? 0) * n * 100))}
        {box("coins", "Coins, total ₹", count?.coinsPaise ?? 0)}
      </div>
      <div className="flex justify-between rounded-xl bg-slate-100 px-6 py-3 text-xl font-bold">
        <span>Counted</span>
        <span className="tabular-nums">{count ? `₹${formatRupees(countTotal(count))}` : "—"}</span>
      </div>
      {scanned && <p className="text-red-600">That was a barcode scan: check the number in this box</p>}
      {!count && <p className="text-red-600">Enter numbers only</p>}
      {error && <p className="text-red-600">{error}</p>}
      <div className="flex gap-3">
        <button type="button" tabIndex={-1} onClick={onCancel} className={plainButton}>{cancelLabel}</button>
        <button type="button" tabIndex={-1} onClick={onOpenDrawer} className={plainButton}>Open drawer (F9)</button>
        <button tabIndex={-1} disabled={busy || !count} className={`${primaryButton} flex-1`}>Check (Enter)</button>
      </div>
    </form>
  )
}
