import { useEffect, useRef, useState, type KeyboardEvent } from "react"
import { useLoneKeys } from "../../hooks/useLoneKeys"
import { SETTLE_MS, useSettled } from "../../hooks/useSettled"
import { plainButton } from "../Window"

interface Props {
  choices: { label: string; run: () => void }[]
  error: string | null
  onClose: () => void
}

/** Choose with 1, 2, 3…, or ↑ ↓ and Enter. */
export function CashMenu({ choices, error, onClose }: Props) {
  const [index, setIndex] = useState(0)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => box.current?.focus(), [])
  const isSettled = useSettled()
  const ranAt = useRef(-Infinity)
  /** A choice that leaves the menu open, such as printing, runs once for a double press */
  const run = (i: number) => {
    if (performance.now() - ranAt.current < SETTLE_MS) return
    ranAt.current = performance.now()
    choices[i].run()
  }
  const onNumber = useLoneKeys(Object.fromEntries(choices.map((_, i) => [String(i + 1), () => run(i)])))
  const onKeyDown = (e: KeyboardEvent) => {
    onNumber(e)
    if (e.key === "ArrowUp" || e.key === "ArrowDown") setIndex((index + (e.key === "ArrowUp" ? -1 : 1) + choices.length) % choices.length)
    else if (e.key !== "Enter") return
    else if (isSettled(e)) run(index)
    e.preventDefault()
  }
  return (
    <div ref={box} tabIndex={-1} onKeyDown={onKeyDown} className="flex min-h-[400px] w-[460px] shrink-0 flex-col gap-3 p-8 outline-none">
      {choices.map((c, i) => (
        <button key={c.label} tabIndex={-1} onClick={() => run(i)} className={`flex items-center gap-4 rounded-xl border-2 px-5 py-4 text-left text-lg ${i === index ? "border-brand bg-brand/5 font-semibold text-brand" : "border-slate-200 hover:bg-slate-50"}`}>
          <span className="w-8 rounded-md bg-slate-100 py-0.5 text-center font-mono text-base text-slate-700">{i + 1}</span>
          {c.label}
        </button>
      ))}
      {error && <p className="text-red-600">{error}</p>}
      <span className="flex-1" />
      <button tabIndex={-1} onClick={onClose} className={plainButton}>Close (Esc)</button>
    </div>
  )
}
