import type { PrinterConfig, StoreInfo } from "../../shared/types"
import type { Notice } from "../hooks/useBilling"

interface Props {
  store: StoreInfo
  printer: PrinterConfig
  notice: Notice | null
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

export function TopBar({ store, printer, notice, onBills, onSettings, onHelp }: Props) {
  return (
    <header className="flex items-center gap-4 bg-slate-900 px-5 py-3 text-white">
      <div className="text-lg font-bold">{store.name}</div>
      <span className="rounded-md bg-white/10 px-2 py-0.5 text-sm">{store.counterCode ? `Counter ${store.counterCode}` : "Counter not set up"}</span>
      <div className="flex-1 truncate text-center">
        {notice && (
          <span className={notice.tone === "error" ? "rounded-md bg-red-500 px-3 py-1" : "rounded-md bg-emerald-600 px-3 py-1"}>
            {notice.text}
          </span>
        )}
      </div>
      <span className="text-sm text-slate-300">{PRINTER_LABEL[printer.transport]}</span>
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
