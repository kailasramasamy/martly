import { useCallback, useEffect, useRef, useState } from "react"
import type { BackupFile, BackupStatus, Restored } from "../../../shared/backup"
import { ipcErrorMessage } from "../../../shared/errors"
import { useAttempt } from "../../hooks/useAttempt"
import { pos } from "../../lib/api"
import { keyHandler } from "../../lib/keys"
import { plainButton, primaryButton, Window } from "../Window"
import { RestoreForm } from "./RestoreForm"

const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })
const size = (bytes: number) => `${(bytes / 1_048_576).toFixed(1)} MB`

/** Backups, a tab of Settings: F2 choose the folder, F3 back up now, ↑ ↓ and Enter to restore one. */
export function BackupPanel({ onLock }: { onLock: (locked: boolean) => void }) {
  const { busy, error, setError, attempt } = useAttempt()
  const [status, setStatus] = useState<BackupStatus | null>(null)
  const [files, setFiles] = useState<BackupFile[]>([])
  const [index, setIndex] = useState(0)
  const [restoring, setRestoring] = useState<BackupFile | null>(null)
  const [restored, setRestored] = useState<Restored | null>(null)
  /** Says that the copy just asked for was made, or why not */
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const [working, setWorking] = useState(false)
  // from the moment a restore starts until the app restarts, Settings stays on this tab
  useEffect(() => onLock(working || restored !== null), [working, restored, onLock])
  // the keys work from the start, and again after leaving the restore form
  useEffect(() => { if (!restoring) box.current?.focus() }, [restoring])
  const refresh = useCallback(async (now?: BackupStatus) => {
    const next = now ?? (await pos.backupStatus())
    setStatus(next)
    setFiles(next.folder ? await pos.listBackups().catch((err: unknown) => (setError(ipcErrorMessage(err)), [])) : [])
  }, [setError])
  useEffect(() => void refresh(), [refresh])
  const made = async (next: BackupStatus) => {
    setResult(next.error ? { ok: false, text: `Backup failed: ${next.error}` } : { ok: true, text: `Backup done at ${when(next.at ?? "")}. The copy was checked and opens.` })
    await refresh(next)
  }
  const choose = () => void attempt(async () => {
    setResult(null)
    const folder = await pos.chooseBackupFolder()
    if (folder) await made(await pos.setBackupFolder(folder))
  })
  const backUp = () => void attempt(async () => {
    setResult(null)
    await made(await pos.backupNow())
  })
  const move = (step: number) => files.length > 0 && setIndex((index + step + files.length) % files.length)
  // the people and the screen may be different now: start again from the login
  if (restored) return <Done restored={restored} />
  const keys: Record<string, () => void> = restoring
    ? { Escape: () => setRestoring(null) }
    : { F2: choose, F3: backUp, ArrowUp: () => move(-1), ArrowDown: () => move(1), Enter: () => setRestoring(files[index] ?? null) }
  return (
    <div ref={box} tabIndex={-1} data-first onKeyDown={keyHandler(busy || working ? {} : keys)} className="h-full space-y-4 overflow-y-auto p-8 outline-none">
        {status && <Status status={status} />}
        {error && <p className="text-red-600">{error}</p>}
        {result && !restoring && <p className={`rounded-xl px-4 py-3 font-semibold ${result.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>{result.text}</p>}
        {restoring ? <RestoreForm file={restoring} onRestored={setRestored} onCancel={() => setRestoring(null)} onWorking={setWorking} /> : (
          <>
            <div className="flex gap-3">
              <button tabIndex={-1} disabled={busy} onClick={choose} className={plainButton}>{status?.folder ? "Change folder" : "Choose folder"} (F2)</button>
              <button tabIndex={-1} disabled={busy || !status?.folder} onClick={backUp} className={plainButton}>{busy ? "Working…" : "Back up now (F3)"}</button>
            </div>
            <FileList files={files} index={index} onPick={(i) => { setIndex(i); setRestoring(files[i]) }} />
          </>
        )}
    </div>
  )
}

function Status({ status }: { status: BackupStatus }) {
  if (!status.folder) return <p className="rounded-xl bg-red-50 px-4 py-3 text-red-700">No backup folder yet. Plug in a USB stick or choose a shared folder (F2).</p>
  return (
    <div className="space-y-1 rounded-xl bg-slate-50 px-4 py-3">
      <p className="break-all"><span className="text-slate-500">Folder: </span>{status.folder}</p>
      <p><span className="text-slate-500">Last good copy: </span>{status.at ? when(status.at) : "none yet"}</p>
      {status.error && <p className="font-semibold text-red-600">Last try failed: {status.error}</p>}
      {status.sameDisk && <p className="text-amber-700">This folder is on the counter's own disk: if the disk breaks, the backup goes with it. A USB stick or another computer is safer.</p>}
    </div>
  )
}

function FileList({ files, index, onPick }: { files: BackupFile[]; index: number; onPick: (i: number) => void }) {
  if (files.length === 0) return <p className="text-slate-500">No backups in this folder yet.</p>
  return (
    <div>
      <p className="mb-2 text-sm text-slate-500">To restore one: ↑ ↓ and Enter</p>
      <ul className="max-h-72 space-y-1 overflow-y-auto">
        {files.map((f, i) => (
          <li key={f.name} ref={(row) => { if (i === index) row?.scrollIntoView({ block: "nearest" }) }}>
            <button tabIndex={-1} onClick={() => onPick(i)} className={`flex w-full justify-between rounded-lg px-4 py-2 text-left ${i === index ? "bg-brand text-white" : "hover:bg-slate-100"}`}>
              <span className="font-medium">{f.day} · Counter {f.counterCode}</span>
              <span className="text-sm">saved {when(f.savedAt)} · {size(f.bytes)}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

function Done({ restored }: { restored: Restored }) {
  const reload = () => window.location.reload()
  return (
    <Window title="Restored" keys={{ Enter: reload, Escape: reload }}>
      <div className="space-y-4 p-8">
        <p className="text-lg">The backup is back on this counter. Everyone logs in again.</p>
        {restored.nextInvoiceNo && <p>The next bill will be <b>{restored.nextInvoiceNo}</b>.</p>}
        <p className="break-all text-sm text-slate-500">What was here before is saved as {restored.savedAs}</p>
        <button autoFocus onClick={reload} className={`${primaryButton} w-full`}>Log in (Enter)</button>
      </div>
    </Window>
  )
}
