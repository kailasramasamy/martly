import type { PrinterConfig, StoreInfo } from "../../shared/types"
import type { Notice } from "../hooks/useBilling"

interface Props {
  store: StoreInfo
  printer: PrinterConfig
  notice: Notice | null
  /** A dialog is open: Tab must not reach these buttons behind it */
  blocked: boolean
  heldCount: number
  onHeld: () => void
  onItems: () => void
  onBills: () => void
  onSettings: () => void
  onHelp: () => void
}

const PRINTER_LABEL: Record<PrinterConfig["transport"], string> = {
  preview: "Preview printer",
  tcp: "Network printer",
  device: "USB printer",
  cups: "Print queue",
}

export function TopBar({ store, printer, notice, blocked, heldCount, onHeld, onItems, onBills, onSettings, onHelp }: Props) {
  return (
    <header inert={blocked} className="flex items-center gap-4 bg-slate-900 px-5 py-3 text-white">
      <div className="text-lg font-bold">{store.name}</div>
      <span className="rounded-md bg-white/10 px-2 py-0.5 text-sm">{store.counterCode ? `Counter ${store.counterCode}` : "Counter not set up"}</span>
      <div data-notice className="line-clamp-2 min-w-0 flex-1 text-center">
        {notice && (
          <span className={notice.tone === "error" ? "box-decoration-clone rounded-md bg-red-500 px-3 py-1" : "box-decoration-clone rounded-md bg-emerald-600 px-3 py-1"}>
            {notice.text}
          </span>
        )}
      </div>
      <span className="text-sm text-slate-300">{PRINTER_LABEL[printer.transport]}</span>
      <button onClick={onHeld} className={`rounded-lg px-3 py-1.5 text-sm ${heldCount > 0 ? "bg-amber-400 font-semibold text-slate-900 hover:bg-amber-300" : "bg-white/10 hover:bg-white/20"}`}>
        {heldCount} held (F4)
      </button>
      <button onClick={onItems} className="rounded-lg bg-white/10 px-3 py-1.5 text-sm hover:bg-white/20">
        Items (F5)
      </button>
      <button onClick={onBills} className="rounded-lg bg-white/10 px-3 py-1.5 text-sm hover:bg-white/20">
        Bills (F8)
      </button>
      <button onClick={onHelp} className="rounded-lg bg-white/10 px-3 py-1.5 text-sm hover:bg-white/20">
        Keys (F1)
      </button>
      <button onClick={onSettings} className="rounded-lg bg-white/10 px-3 py-1.5 text-sm hover:bg-white/20">
        Settings (F11)
      </button>
    </header>
  )
}
