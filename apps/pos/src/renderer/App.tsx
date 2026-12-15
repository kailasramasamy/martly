import { useCallback, useEffect, useRef, useState } from "react"
import { Dialogs } from "./components/Dialogs"
import { ScannerSimulator } from "./components/ScannerSimulator"
import { TopBar } from "./components/TopBar"
import { Workspace } from "./components/Workspace"
import { useBilling } from "./hooks/useBilling"
import { useCounterKeys } from "./hooks/useCounterKeys"
import { useSettings } from "./hooks/useSettings"
import { settingsProblem } from "../shared/settings"
import { NO_DIALOG, type Dialog } from "./lib/dialog"
import { cacheThumbnails } from "./lib/thumbnails"

export function App() {
  const { settings, save: saveSettings } = useSettings()
  const [dialog, setDialog] = useState<Dialog>(NO_DIALOG)
  const billing = useBilling(settings)
  const scanRef = useRef<HTMLInputElement>(null)
  useEffect(() => void cacheThumbnails(), [])
  const openPayment = () => void billing.scansDone().then(() => setDialog({ kind: "pay" }))
  useCounterKeys({ billing, dialog, setDialog, onPay: openPayment, scanRef })

  const closeDialog = useCallback(() => setDialog(NO_DIALOG), [])
  // focus always returns to the barcode box, so the scanner keeps working
  useEffect(() => {
    if (dialog.kind === "none") scanRef.current?.focus()
  }, [dialog.kind])
  // a counter that can't bill yet (no counter code) starts in Settings
  const needsSetup = settings !== null && settingsProblem(settings) !== null
  useEffect(() => {
    if (needsSetup) setDialog({ kind: "settings" })
  }, [needsSetup])

  if (!settings) return null
  return (
    <div className="flex h-full flex-col">
      <TopBar
        store={settings.store}
        printer={settings.printer}
        notice={billing.notice}
        onBills={() => setDialog({ kind: "bills" })}
        onSettings={() => setDialog({ kind: "settings" })}
        onHelp={() => setDialog({ kind: "help" })}
      />
      <Workspace billing={billing} printer={settings.printer} scanRef={scanRef} setDialog={setDialog} onPay={openPayment} blocked={dialog.kind !== "none"} />
      {import.meta.env.DEV && <ScannerSimulator />}
      <Dialogs dialog={dialog} billing={billing} settings={settings} saveSettings={saveSettings} onClose={closeDialog} />
    </div>
  )
}
