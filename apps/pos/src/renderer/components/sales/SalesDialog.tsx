import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react"
import { daysText, PERIODS, type Days, type SalesReport } from "../../../shared/salesReport"
import type { Notice } from "../../hooks/useBilling"
import { useLoneKeys } from "../../hooks/useLoneKeys"
import { useSalesReport } from "../../hooks/useSalesReport"
import { NoticeBar } from "../NoticeBar"
import { plainButton, primaryButton, Window } from "../Window"
import { DatesForm } from "./DatesForm"
import { SalesFigures } from "./SalesFigures"

interface Props {
  notice: Notice | null
  onPrint: (report: SalesReport) => void
  onClose: () => void
}

/** What this counter sold, for managers: choose the days with 1 to 5 or ↑ ↓, Page Up and Page Down scroll, Tab changes the top items, F10 prints it. */
export function SalesDialog({ notice, onPrint, onClose }: Props) {
  const [chosen, setChosen] = useState<{ label: string; days: Days }>(() => ({ label: PERIODS[0].label, days: PERIODS[0].days(new Date()) }))
  const [typing, setTyping] = useState(false)
  const [byQty, setByQty] = useState(false)
  const { report, error } = useSalesReport(chosen.days)
  const openedWith = useRef(notice) // a notice from before this window opened is about something else
  const body = useRef<HTMLDivElement>(null)
  // takes focus back from the dates, so that 1 to 5 choose again
  useEffect(() => {
    if (!typing) body.current?.focus()
  }, [typing])

  const show = (label: string, days: Days) => {
    setChosen({ label, days })
    setTyping(false)
  }
  const choices = [...PERIODS.map(({ label, days }) => ({ label, run: () => show(label, days(new Date())) })), { label: "Choose dates", run: () => setTyping(true) }]
  const onNumber = useLoneKeys(Object.fromEntries(choices.map((c, i) => [String(i + 1), c.run])))
  const onKeyDown = (e: KeyboardEvent) => {
    if (!(e.target instanceof HTMLInputElement)) onNumber(e)
  }
  const current = typing ? "Choose dates" : chosen.label
  const move = (by: number) => choices[choices.findIndex((c) => c.label === current) + by]?.run()
  const scroll = (pages: number) => body.current?.scrollBy({ top: pages * body.current.clientHeight * 0.8 })
  const print = () => {
    if (report) onPrint(report)
  }
  const escape = typing ? () => setTyping(false) : onClose
  // while dates are typed, Tab goes to the second box, and the figures beside them are still the old ones
  const always = { Escape: escape, ArrowUp: () => move(-1), ArrowDown: () => move(1), PageUp: () => scroll(-1), PageDown: () => scroll(1) }
  const keys: Record<string, () => void> = typing ? always : { ...always, F10: print, Tab: () => setByQty(!byQty) }
  return (
    <Window title={`Sales on this counter: ${chosen.label}, ${daysText(chosen.days)}`} solid width="w-[1280px] h-[92vh]" keys={keys}>
      <div className="flex min-h-0 flex-1" onKeyDown={onKeyDown}>
        <PeriodMenu choices={choices} current={current}>
          {typing && <DatesForm onChoose={(days) => show("Choose dates", days)} />}
          <span className="flex-1" />
          <p className="text-center text-xs text-slate-500">↑ ↓ choose · PgUp PgDn scroll</p>
          {!typing && <button tabIndex={-1} disabled={!report} onClick={print} className={primaryButton}>Print (F10)</button>}
          <button tabIndex={-1} onClick={escape} className={plainButton}>{typing ? "Back" : "Close"} (Esc)</button>
        </PeriodMenu>
        <div ref={body} tabIndex={-1} className="min-w-0 flex-1 overflow-y-auto p-5 outline-none">
          {error && <p className="text-red-600">Sales can't be shown: {error}</p>}
          {report && <SalesFigures report={report} byQty={byQty} onToggle={() => setByQty(!byQty)} />}
        </div>
      </div>
      {notice && notice !== openedWith.current && <NoticeBar notice={notice} />}
    </Window>
  )
}

interface MenuProps {
  choices: { label: string; run: () => void }[]
  current: string
  /** What goes below the choices */
  children: ReactNode
}

function PeriodMenu({ choices, current, children }: MenuProps) {
  return (
    <div className="flex w-[230px] shrink-0 flex-col gap-2 border-r border-slate-200 p-4">
      {choices.map((c, i) => (
        <button key={c.label} tabIndex={-1} onClick={c.run} className={`flex items-center gap-3 rounded-xl border-2 px-3 py-2.5 text-left ${current === c.label ? "border-brand bg-brand/5 font-semibold text-brand" : "border-slate-200 hover:bg-slate-50"}`}>
          <span className="w-7 rounded-md bg-slate-100 text-center font-mono text-sm text-slate-700">{i + 1}</span>
          {c.label}
        </button>
      ))}
      {children}
    </div>
  )
}
