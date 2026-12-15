import { keepFocus } from "../../lib/focus"

/** Shown when a bill that was brought back no longer matches what the customer was told. */
export function ChangesDialog({ changes, onClose }: { changes: string[]; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center bg-slate-900/50" onMouseDown={keepFocus} onKeyDown={(e) => {
        // the Enter that brought the bill back may still be held down; it must not close this unread
        if (e.key === "Enter" && e.repeat) e.preventDefault()
        if (e.key !== "Escape") return
        e.preventDefault()
        onClose()
      }}>
      <div className="w-[520px] space-y-4 rounded-2xl bg-white p-6 shadow-xl">
        <h2 className="text-xl font-semibold">This bill has changed</h2>
        <ul className="max-h-[50vh] list-disc space-y-1 overflow-y-auto pl-5 text-slate-700">
          {changes.map((change, i) => <li key={i}>{change}</li>)}
        </ul>
        <button autoFocus onClick={onClose} className="w-full rounded-xl bg-brand py-3 font-semibold text-white hover:bg-brand-dark">OK (Enter)</button>
      </div>
    </div>
  )
}
