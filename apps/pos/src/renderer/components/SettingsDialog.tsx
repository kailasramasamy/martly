import { useState, type ReactNode } from "react"
import { isUpiId } from "../../shared/payments"
import { settingsProblem } from "../../shared/settings"
import { StaffDialog } from "./staff/StaffDialog"
import type { PosSettings, PrinterConfig, PrinterTransport, StoreInfo } from "../../shared/types"

interface Props {
  initial: PosSettings
  onSave: (settings: PosSettings) => Promise<void>
  onTestPrint: (settings: PosSettings) => Promise<void>
  onClose: () => void
}

const TRANSPORTS: { value: PrinterTransport; label: string }[] = [
  { value: "preview", label: "Preview on screen (no printer)" },
  { value: "tcp", label: "Network printer (Ethernet, port 9100)" },
  { value: "device", label: "USB on Linux (/dev/usb/lp0)" },
  { value: "cups", label: "Raw print queue (CUPS, macOS/Linux)" },
]

const inputClass = "mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-brand"

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block text-sm">
      <span className="text-slate-500">{label}</span>
      {children}
    </label>
  )
}

const text = (value: string, onChange: (v: string) => void) => (
  <input className={inputClass} value={value} onChange={(e) => onChange(e.target.value)} />
)
const num = (value: number, onChange: (v: number) => void) => (
  <input className={inputClass} type="number" value={value} onChange={(e) => onChange(Number(e.target.value))} />
)

export function SettingsDialog({ initial, onSave, onTestPrint, onClose }: Props) {
  const [settings, setSettings] = useState(initial)
  const { printer, store } = settings
  const [showStaff, setShowStaff] = useState(false)
  const problem = settingsProblem(settings)
  const setPrinter = (patch: Partial<PrinterConfig>) => setSettings((s) => ({ ...s, printer: { ...s.printer, ...patch } }))
  const setStore = (patch: Partial<StoreInfo>) => setSettings((s) => ({ ...s, store: { ...s.store, ...patch } }))

  if (showStaff) return <StaffDialog onClose={() => setShowStaff(false)} />
  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center bg-slate-900/50" onKeyDown={(e) => {
        if (e.key === "F2") setShowStaff(true)
        else if (e.key === "Escape") onClose()
        else return
        e.preventDefault()
      }}>
      <div className="max-h-[94vh] w-[600px] space-y-4 overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-semibold">Counter settings</h2>
          <button onClick={() => setShowStaff(true)} className="rounded-xl border border-slate-300 px-4 py-2 hover:bg-slate-50">Cashiers and managers (F2)</button>
        </div>
        <Field label="Printer connection">
          <select autoFocus className={inputClass} value={printer.transport} onChange={(e) => setPrinter({ transport: e.target.value as PrinterTransport })}>
            {TRANSPORTS.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          {printer.transport === "tcp" && <Field label="Printer IP">{text(printer.host, (host) => setPrinter({ host }))}</Field>}
          {printer.transport === "tcp" && <Field label="Port">{num(printer.port, (port) => setPrinter({ port }))}</Field>}
          {printer.transport === "device" && <Field label="Device path">{text(printer.devicePath, (devicePath) => setPrinter({ devicePath }))}</Field>}
          {printer.transport === "cups" && <Field label="Queue name">{text(printer.cupsQueue, (cupsQueue) => setPrinter({ cupsQueue }))}</Field>}
          <Field label="Paper width (dots)">{num(printer.paperDots, (paperDots) => setPrinter({ paperDots }))}</Field>
          <Field label="Characters per line">{num(printer.charsPerLine, (charsPerLine) => setPrinter({ charsPerLine }))}</Field>
          <StoreFields store={store} setStore={setStore} />
        </div>
        {problem && <p className="text-sm text-red-600">{problem}</p>}
        <div className="flex gap-3 pt-2">
          <button disabled={!!problem} onClick={() => void onTestPrint(settings)} className="disabled:text-slate-300 rounded-xl border border-slate-300 px-4 py-2 hover:bg-slate-50">Test print</button>
          <span className="flex-1" />
          <button onClick={onClose} className="rounded-xl px-4 py-2 text-slate-600 hover:bg-slate-50">Cancel (Esc)</button>
          <button disabled={!!problem} onClick={() => void onSave(settings)} className="disabled:bg-slate-300 rounded-xl bg-brand px-5 py-2 font-semibold text-white hover:bg-brand-dark">Save</button>
        </div>
      </div>
    </div>
  )
}

function StoreFields({ store, setStore }: { store: StoreInfo; setStore: (patch: Partial<StoreInfo>) => void }) {
  return (
    <>
      <Field label="Store name">{text(store.name, (name) => setStore({ name }))}</Field>
      <Field label="Store name (Tamil)">{text(store.nameTa, (nameTa) => setStore({ nameTa }))}</Field>
      <Field label="GSTIN">{text(store.gstin, (gstin) => setStore({ gstin }))}</Field>
      <Field label="Counter code (different on every counter)">{text(store.counterCode, (counterCode) => setStore({ counterCode: counterCode.trim().toUpperCase() }))}</Field>
      <Field label="UPI ID for the payment QR (e.g. psbstores@okaxis)">
        {text(store.upiId, (upiId) => setStore({ upiId: upiId.trim() }))}
        {store.upiId && !isUpiId(store.upiId) && <span className="text-xs text-red-600">Doesn't look like a UPI ID (name@bank)</span>}
      </Field>
      <Field label="Days for returns (after that, the manager decides)">{num(store.returnDays, (returnDays) => setStore({ returnDays }))}</Field>
      <Field label="Cash short or extra without a manager (₹)">{num(store.cashLimit, (cashLimit) => setStore({ cashLimit }))}</Field>
    </>
  )
}
