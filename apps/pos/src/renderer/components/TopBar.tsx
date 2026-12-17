import type { ClockStatus } from "../../shared/clock"
import type { PrinterConfig, StoreInfo } from "../../shared/types"
import type { Notice } from "../hooks/useBilling"

interface Props {
  store: StoreInfo
  printer: PrinterConfig
  notice: Notice | null
  /** A dialog is open: Tab must not reach these buttons behind it */
  blocked: boolean
  heldCount: number
  cashier: string
  isManager: boolean
  /** For managers: what is wrong with the backups */
  backupWarning: string | null
  clock: ClockStatus
  onCash: () => void
  onSwitch: () => void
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

export function TopBar({ store, printer, notice, blocked, heldCount, cashier, isManager, backupWarning, clock, onCash, onSwitch, onHeld, onItems, onBills, onSettings, onHelp }: Props) {
  return (
    <header inert={blocked} className="bg-slate-900 text-white">
      <div className="flex items-center gap-4 whitespace-nowrap px-5 py-3">
        <div className="text-lg font-bold">{store.name}</div>
        <span className="rounded-md bg-white/10 px-2 py-0.5 text-sm">{store.counterCode ? `Counter ${store.counterCode}` : "Counter not set up"}</span>
        <span className="flex-1" />
        {backupWarning && <button onClick={onSettings} className="rounded-lg bg-red-600 px-3 py-1.5 text-sm font-semibold hover:bg-red-500">{backupWarning}</button>}
        <span className="text-sm text-slate-300">{PRINTER_LABEL[printer.transport]}</span>
        <button onClick={onHeld} className={`rounded-lg px-3 py-1.5 text-sm ${heldCount > 0 ? "bg-amber-400 font-semibold text-slate-900 hover:bg-amber-300" : "bg-white/10 hover:bg-white/20"}`}>
          {heldCount} held (F4)
        </button>
        <button onClick={onItems} className="rounded-lg bg-white/10 px-3 py-1.5 text-sm hover:bg-white/20">
          Items (F5)
        </button>
        <button onClick={onCash} className="rounded-lg bg-white/10 px-3 py-1.5 text-sm hover:bg-white/20">
          {isManager ? "Cash / Shift / Sales" : "Cash / End shift"} (F6)
        </button>
        <button onClick={onSwitch} title="Switch cashier" className="max-w-40 truncate rounded-lg bg-white/10 px-3 py-1.5 text-sm font-semibold hover:bg-white/20">
          {cashier} (F7)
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
      </div>
      {(clock.problem ?? clock.note) && (
        <div data-clock className={`px-5 py-2 text-center font-semibold ${clock.problem ? "bg-red-700" : "bg-amber-400 text-slate-900"}`}>{clock.problem ?? clock.note}</div>
      )}
      {/* always there, so a message coming or going doesn't move the bill */}
      <div data-notice className={`line-clamp-2 min-h-8 px-5 py-1 text-center ${notice ? (notice.tone === "error" ? "bg-red-500" : "bg-emerald-600") : "bg-slate-800"}`}>
        {notice?.text}
      </div>
    </header>
  )
}
