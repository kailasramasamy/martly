import { useEffect, useRef, useState, type KeyboardEvent, type Ref } from "react"
import { ipcErrorMessage } from "../../../shared/errors"
import { isCounterCode, settingsProblem } from "../../../shared/settings"
import type { PosSettings, PrinterConfig, StoreInfo } from "../../../shared/types"
import { keepFocus } from "../../lib/focus"
import { BackupPanel } from "../backup/BackupPanel"
import { StaffPanel } from "../staff/StaffPanel"
import { LogPanel } from "./LogPanel"
import { CounterTab, PrinterTab, ReceiptTab, SampleReceipt, StoreTab } from "./FormTabs"

interface Props {
  initial: PosSettings
  onSave: (settings: PosSettings) => Promise<void>
  onTestPrint: (settings: PosSettings) => Promise<void>
  onClose: () => void
}

const TABS = [
  { id: "store", label: "Store" },
  { id: "receipt", label: "Receipt" },
  { id: "counter", label: "Counter" },
  { id: "printer", label: "Printer" },
  { id: "staff", label: "Cashiers and managers", key: "F2" },
  { id: "backups", label: "Backups", key: "F3" },
  { id: "log", label: "Problems log" },
] as const
type Tab = (typeof TABS)[number]["id"]

/** Settings, for managers: ↑ ↓ choose a tab on the left, Tab or Enter goes into it; Ctrl+S saves, Esc closes. */
export function SettingsDialog({ initial, onSave, onTestPrint, onClose }: Props) {
  const [settings, setSettings] = useState(initial)
  // a new counter has no code yet: it starts where that is typed
  const [tab, setTab] = useState<Tab>(isCounterCode(initial.store.counterCode) ? "store" : "counter")
  const { nav, panel, enter, open, back } = useTabFocus(tab, setTab)
  const [saveError, setSaveError] = useState<string | null>(null)
  /** Focus is on the list of tabs, where Esc closes; inside a tab it goes back to the list */
  const [onList, setOnList] = useState(true)
  const [locked, setLocked] = useState(false) // a restore is running or done: the only way on is its restart
  const problem = settingsProblem(settings) ?? saveError
  const change = (next: (s: PosSettings) => PosSettings) => {
    setSaveError(null)
    setSettings(next)
  }
  const setPrinter = (patch: Partial<PrinterConfig>) => change((s) => ({ ...s, printer: { ...s.printer, ...patch } }))
  const setStore = (patch: Partial<StoreInfo>) => change((s) => ({ ...s, store: { ...s.store, ...patch } }))
  const move = (step: number) => setTab(TABS[(TABS.findIndex((t) => t.id === tab) + step + TABS.length) % TABS.length].id)
  const save = () => void (problem || onSave(settings).catch((err: unknown) => setSaveError(`Not saved: ${ipcErrorMessage(err)}`)))
  const onKeyDown = (e: KeyboardEvent) => {
    if (locked) return e.preventDefault()
    const inNav = nav.current?.contains(document.activeElement) ?? false
    if (e.key === "Escape") {
      // from inside a tab, Esc goes back to the list; from the list it closes
      if (inNav) onClose()
      else back()
    }
    else if ((e.ctrlKey || e.metaKey) && e.key === "s") save()
    else if (e.key === "PageUp" || e.key === "PageDown") move(e.key === "PageUp" ? -1 : 1)
    else if (e.key === "F2" || e.key === "F3") open(e.key === "F2" ? "staff" : "backups")
    else if (inNav && (e.key === "ArrowUp" || e.key === "ArrowDown")) move(e.key === "ArrowUp" ? -1 : 1)
    else if (inNav && (e.key === "Enter" || e.key === "ArrowRight")) enter()
    else if (!inNav && e.key === "ArrowLeft" && atStart(e.target)) back()
    else return
    e.preventDefault()
  }
  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center bg-slate-900/50" onMouseDown={keepFocus} onKeyDown={onKeyDown} onFocus={(e) => setOnList(nav.current?.contains(e.target) ?? false)}>
      <div className="flex h-[88vh] w-[1100px] max-w-[95vw] flex-col overflow-hidden rounded-2xl bg-white shadow-xl">
        <h2 className="border-b border-slate-200 px-8 py-5 text-xl font-semibold">Counter settings</h2>
        <div className="flex min-h-0 flex-1">
          <TabList ref={nav} tab={tab} onChoose={(next) => { if (!locked) setTab(next) }} />
          <div ref={panel} className="min-w-0 flex-1 overflow-y-auto">
            <TabBody tab={tab} settings={settings} setStore={setStore} setPrinter={setPrinter} onBack={back} onLock={setLocked} />
          </div>
        </div>
        <Footer problem={problem} onTestPrint={tab === "printer" ? () => void onTestPrint(settings) : null} escape={onList ? { label: "Close", act: onClose } : { label: "Back to the list", act: back }} onSave={save} locked={locked} />
      </div>
    </div>
  )
}

/** ← goes back to the list of tabs, except where it moves the cursor in a box that has text before it */
function atStart(target: EventTarget): boolean {
  if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) return true
  return (target.selectionStart ?? 0) === 0 && (target.selectionEnd ?? 0) === 0
}

/** Focus follows the tab: back to the list of tabs after choosing one, or into it after F2 or F3 so its own keys work at once */
function useTabFocus(tab: Tab, setTab: (tab: Tab) => void) {
  const nav = useRef<HTMLElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const back = () => nav.current?.querySelector<HTMLElement>("[aria-selected=true]")?.focus()
  const enter = () => panel.current?.querySelector<HTMLElement>("[data-first], input, select, textarea")?.focus()
  const into = useRef(false)
  // after the tab's own fields have taken focus
  useEffect(() => {
    if (into.current) enter()
    else back()
    into.current = false
  }, [tab])
  const open = (next: Tab) => {
    into.current = true
    setTab(next)
  }
  return { nav, panel, enter, open, back }
}

interface FooterProps {
  problem: string | null
  /** Only on the Printer tab */
  onTestPrint: (() => void) | null
  /** What Esc does where the focus is now */
  escape: { label: string; act: () => void }
  onSave: () => void
  locked: boolean
}

function Footer({ problem, onTestPrint, escape, onSave, locked }: FooterProps) {
  return (
    <div className="flex items-center gap-3 border-t border-slate-200 px-8 py-4">
      {problem ? <p className="flex-1 text-sm text-red-600">{problem}</p> : <p className="flex-1 text-sm text-slate-500">Store, Receipt, Counter and Printer are saved together.</p>}
      {onTestPrint && <button disabled={!!problem} onClick={onTestPrint} className="rounded-xl border border-slate-300 px-4 py-2 hover:bg-slate-50 disabled:text-slate-300">Test print</button>}
      <button disabled={locked} onClick={escape.act} className="rounded-xl disabled:text-slate-300 px-4 py-2 text-slate-600 hover:bg-slate-50">{escape.label} (Esc)</button>
      <button disabled={!!problem || locked} onClick={onSave} className="rounded-xl bg-brand px-5 py-2 font-semibold text-white hover:bg-brand-dark disabled:bg-slate-300">Save (Ctrl+S)</button>
    </div>
  )
}

function TabList({ ref, tab, onChoose }: { ref: Ref<HTMLElement>; tab: Tab; onChoose: (tab: Tab) => void }) {
  return (
    <nav ref={ref} role="tablist" aria-orientation="vertical" className="w-60 shrink-0 space-y-1 border-r border-slate-200 bg-slate-50 p-3">
      {TABS.map((t) => (
        <button key={t.id} role="tab" aria-selected={t.id === tab} tabIndex={t.id === tab ? 0 : -1} onClick={() => onChoose(t.id)}
          className={`flex w-full justify-between rounded-lg px-4 py-3 text-left outline-none ${t.id === tab ? "bg-brand font-semibold text-white focus:ring-2 focus:ring-brand/40 focus:ring-offset-2" : "hover:bg-slate-100"}`}>
          <span>{t.label}</span>
          {"key" in t && <span className="text-sm opacity-70">{t.key}</span>}
        </button>
      ))}
      <p className="px-2 pt-4 text-xs text-slate-500">↑ ↓ choose · → or Enter go in · ← or Esc back here · PgUp PgDn from anywhere</p>
    </nav>
  )
}

interface BodyProps {
  tab: Tab
  settings: PosSettings
  setStore: (patch: Partial<StoreInfo>) => void
  setPrinter: (patch: Partial<PrinterConfig>) => void
  onBack: () => void
  onLock: (locked: boolean) => void
}

function TabBody({ tab, settings, setStore, setPrinter, onBack, onLock }: BodyProps) {
  if (tab === "staff") return <StaffPanel onBack={onBack} />
  if (tab === "backups") return <BackupPanel onLock={onLock} />
  if (tab === "log") return <LogPanel />
  const { store, printer } = settings
  return (
    <div className="flex gap-8 p-8">
      <div className="min-w-0 flex-1 space-y-6">
        {tab === "store" && <StoreTab store={store} setStore={setStore} />}
        {tab === "receipt" && <ReceiptTab store={store} setStore={setStore} />}
        {tab === "counter" && <CounterTab store={store} setStore={setStore} />}
        {tab === "printer" && <PrinterTab printer={printer} setPrinter={setPrinter} />}
      </div>
      {(tab === "store" || tab === "receipt") && <SampleReceipt settings={settings} />}
    </div>
  )
}
