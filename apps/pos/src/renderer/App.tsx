import { useCallback, useEffect, useRef, useState } from "react"
import { Dialogs } from "./components/Dialogs"
import { ScannerSimulator } from "./components/ScannerSimulator"
import { TopBar } from "./components/TopBar"
import { Workspace } from "./components/Workspace"
import { useBilling } from "./hooks/useBilling"
import { useCounterKeys } from "./hooks/useCounterKeys"
import { useSettings } from "./hooks/useSettings"
import { NO_DIALOG, type Dialog } from "./lib/dialog"
import { cacheThumbnails } from "./lib/thumbnails"

export function App() {
  const { settings, save: saveSettings } = useSettings()
  const [dialog, setDialog] = useState<Dialog>(NO_DIALOG)
  const billing = useBilling(settings)
  const scanRef = useRef<HTMLInputElement>(null)
  useEffect(() => void cacheThumbnails(), [])
  useCounterKeys({ billing, dialog, setDialog, scanRef })

  // focus always returns to the barcode box, so the scanner keeps working
  const closeDialog = useCallback(() => {
    setDialog(NO_DIALOG)
    scanRef.current?.focus()
  }, [])

  if (!settings) return null
  return (
    <div className="flex h-full flex-col">
      <TopBar
        store={settings.store}
        printer={settings.printer}
        notice={billing.notice}
        onSettings={() => setDialog({ kind: "settings" })}
        onHelp={() => setDialog({ kind: "help" })}
      />
      <Workspace billing={billing} printer={settings.printer} scanRef={scanRef} setDialog={setDialog} />
      {import.meta.env.DEV && <ScannerSimulator />}
      <Dialogs dialog={dialog} billing={billing} settings={settings} saveSettings={saveSettings} onClose={closeDialog} />
    </div>
  )
}
