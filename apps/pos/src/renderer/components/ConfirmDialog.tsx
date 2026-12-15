import { keepFocus } from "../lib/focus"

interface Props {
  title: string
  detail?: string
  confirmLabel: string
  onConfirm: () => void
  onCancel: () => void
}

/** Yes/no question answered from the keyboard: Enter confirms, Esc cancels. */
export function ConfirmDialog({ title, detail, confirmLabel, onConfirm, onCancel }: Props) {
  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center bg-slate-900/50" onMouseDown={keepFocus} onKeyDown={(e) => {
        if (e.key !== "Escape") return
        e.preventDefault() // handled here; the cart must not act on it too
        onCancel()
      }}>
      <form
        className="w-[440px] space-y-4 rounded-2xl bg-white p-6 shadow-xl"
        onSubmit={(e) => {
          e.preventDefault()
          onConfirm()
        }}
      >
        <h2 className="text-xl font-semibold">{title}</h2>
        {detail && <p className="text-slate-600">{detail}</p>}
        <div className="flex gap-3">
          <button type="button" onClick={onCancel} className="flex-1 rounded-xl border border-slate-300 py-3 font-medium hover:bg-slate-50">
            No (Esc)
          </button>
          <button autoFocus className="flex-1 rounded-xl bg-red-600 py-3 font-semibold text-white hover:bg-red-700">
            {confirmLabel} (Enter)
          </button>
        </div>
      </form>
    </div>
  )
}
