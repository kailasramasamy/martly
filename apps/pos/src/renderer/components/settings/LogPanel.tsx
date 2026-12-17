import { useEffect, useRef, useState } from "react"
import { ipcErrorMessage } from "../../../shared/errors"
import { useAttempt } from "../../hooks/useAttempt"
import { pos } from "../../lib/api"
import { keyHandler } from "../../lib/keys"
import { plainButton } from "../Window"

const TONE = { ERROR: "text-red-700", REFUSED: "text-amber-700", INFO: "text-slate-500" } as Record<string, string>

/** What went wrong on this counter, newest at the bottom; Enter saves the whole log to the backup folder to hand on */
export function LogPanel() {
  const { busy, error, setError, attempt } = useAttempt()
  const [lines, setLines] = useState<string[] | null>(null)
  const [saved, setSaved] = useState<string | null>(null)
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => void pos.readLog().then(setLines, (err: unknown) => setError(ipcErrorMessage(err))), [setError])
  useEffect(() => {
    // a block, not an expression: scrollIntoView returns a promise here, which React would take for a cleanup
    end.current?.scrollIntoView({ block: "end" })
  }, [lines])
  const save = () => void attempt(async () => setSaved(await pos.saveLogToBackup()))
  return (
    <div tabIndex={-1} data-first onKeyDown={keyHandler(busy ? {} : { Enter: save })} className="flex h-full flex-col gap-3 p-8 outline-none">
      <div className="flex items-center gap-3">
        <p className="flex-1 text-slate-600">What went wrong on this counter, for the people who look after the POS. Kept for 14 days.</p>
        <button tabIndex={-1} disabled={busy} onClick={save} className={plainButton}>{busy ? "Saving…" : "Save to the backup folder (Enter)"}</button>
      </div>
      {saved && <p className="rounded-xl bg-emerald-50 px-4 py-3 font-semibold text-emerald-800">Saved as {saved} in the backup folder</p>}
      {error && <p className="text-red-600">{error}</p>}
      <div className="min-h-0 flex-1 overflow-y-auto rounded-xl bg-slate-50 p-4 font-mono text-xs leading-relaxed">
        {lines?.length === 0 && <p className="text-slate-500">Nothing written yet.</p>}
        {lines?.map((line, i) => <p key={i} className={`break-all ${TONE[line.split(" ")[2]] ?? ""}`}>{line}</p>)}
        <div ref={end} />
      </div>
    </div>
  )
}
