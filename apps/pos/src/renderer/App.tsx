import { useEffect, useRef, useState } from "react"
import { buildTestPage } from "../shared/testPage"
import type { PosSettings } from "../shared/types"
import { PaymentDialog } from "./components/PaymentDialog"
import { ScannerSimulator } from "./components/ScannerSimulator"
import { SettingsDialog } from "./components/SettingsDialog"
import { TopBar } from "./components/TopBar"
import { Workspace } from "./components/Workspace"
import { useBilling } from "./hooks/useBilling"
import { useHotkeys } from "./hooks/useHotkeys"
import { useScanner } from "./hooks/useScanner"
import { useSettings } from "./hooks/useSettings"
import { rasterizeText } from "./lib/raster"
import { cacheThumbnails } from "./lib/thumbnails"

type Dialog = "none" | "pay" | "settings"

export function App() {
  const { settings, save: saveSettings } = useSettings()
  const [dialog, setDialog] = useState<Dialog>("none")
  const billing = useBilling(settings)
  const scanRef = useRef<HTMLInputElement>(null)
  useEffect(() => void cacheThumbnails(), [])

  useScanner(billing.scan, dialog === "none")
  useHotkeys({
    F2: () => scanRef.current?.focus(),
    F12: () => billing.totals.itemCount > 0 && dialog === "none" && setDialog("pay"),
  })

  const testPrint = async (next: PosSettings) => {
    await saveSettings(next)
    const bytes = buildTestPage(next.printer, rasterizeText)
    billing.setReceipt(bytes)
    await billing.print(bytes)
  }
  const closeDialog = () => {
    setDialog("none")
    scanRef.current?.focus()
  }

  if (!settings) return null
  return (
    <div className="flex h-full flex-col">
      <TopBar store={settings.store} printer={settings.printer} notice={billing.notice} onSettings={() => setDialog("settings")} />
      <Workspace billing={billing} printer={settings.printer} scanRef={scanRef} onPay={() => setDialog("pay")} />
      {import.meta.env.DEV && <ScannerSimulator />}
      {dialog === "pay" && (
        <PaymentDialog
          payablePaise={billing.totals.payablePaise}
          onCancel={closeDialog}
          onConfirm={async (tendered) => {
            await billing.checkout(tendered)
            closeDialog()
          }}
        />
      )}
      {dialog === "settings" && (
        <SettingsDialog initial={settings} onClose={closeDialog} onTestPrint={testPrint} onSave={async (s) => { await saveSettings(s); closeDialog() }} />
      )}
    </div>
  )
}
