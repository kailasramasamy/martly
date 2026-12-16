import { useState } from "react"
import type { CashCount, CountResult as Result, Shift, ShiftReport } from "../../../shared/cash"
import { useAttempt } from "../../hooks/useAttempt"
import { pos } from "../../lib/api"
import { Window } from "../Window"
import { CountForm, EMPTY_COUNT, type CountText } from "./CountForm"
import { CountResult, ShiftClosed } from "./CountResult"

interface Props {
  shift: Shift
  /** It has to be closed before billing, so there is no going back, only switching to someone else */
  forced: boolean
  onClosed: (report: ShiftReport) => void
  onOpenDrawer: () => Promise<void>
  onSwitch: () => void
  onCancel: () => void
  onDone: () => void
}

/** End of shift: the cash is counted first, and only then compared with what should be there. */
export function CloseDialog({ shift, forced, onClosed, onOpenDrawer, onSwitch, onCancel, onDone }: Props) {
  const [text, setText] = useState<CountText>(EMPTY_COUNT)
  const [result, setResult] = useState<Result | null>(null)
  const [report, setReport] = useState<ShiftReport | null>(null)
  const { busy, error, attempt } = useAttempt()
  const count = (cash: CashCount) => void attempt(async () => setResult(await pos.countShift(cash)))
  const end = (pin: string) => attempt(async () => {
    const closed = await pos.closeShift(pin)
    setReport(closed)
    onClosed(closed)
  })

  if (report) return <Window title={`${report.staffName}'s shift is closed`}><ShiftClosed report={report} onDone={onDone} /></Window>
  if (result) return <Window title={`End ${shift.staffName}'s shift?`}><CountResult result={result} busy={busy} error={error} onAgain={() => setResult(null)} onEnd={end} /></Window>
  const openDrawer = () => void attempt(onOpenDrawer)
  const leave = forced ? onSwitch : onCancel
  const since = new Date(shift.openedAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })
  return (
    <Window title={forced ? `First close ${shift.staffName}'s shift, open since ${since}` : `Count the cash in ${shift.staffName}'s drawer`} solid={forced} width="w-[640px]"
      keys={{ F9: openDrawer, [forced ? "F7" : "Escape"]: leave }}>
      <CountForm text={text} onText={setText} busy={busy} error={error} cancelLabel={forced ? "Switch cashier (F7)" : "Back (Esc)"} onCancel={leave} onOpenDrawer={openDrawer} onCount={count} />
    </Window>
  )
}
