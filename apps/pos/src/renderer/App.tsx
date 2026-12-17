import { useEffect, useRef } from "react"
import type { Session } from "../shared/cash"
import type { PosSettings } from "../shared/types"
import { AskItem } from "./components/AskItem"
import { CounterDialogs } from "./components/CounterDialogs"
import { Dialogs } from "./components/Dialogs"
import { ScannerSimulator } from "./components/ScannerSimulator"
import { MissedDialogs } from "./components/unlisted/MissedDialogs"
import { TopBar } from "./components/TopBar"
import { Workspace } from "./components/Workspace"
import { useBilling } from "./hooks/useBilling"
import { useBackupWarning } from "./hooks/useBackupWarning"
import { useClockStatus } from "./hooks/useClockStatus"
import { useCounterKeys } from "./hooks/useCounterKeys"
import { useDialogs } from "./hooks/useDialogs"
import { useSession } from "./hooks/useSession"
import { useSettings } from "./hooks/useSettings"
import { cacheThumbnails } from "./lib/thumbnails"

export function App() {
  const { settings, save } = useSettings()
  const { session, refresh, logOut } = useSession()
  if (!settings || !session) return null
  return <Counter settings={settings} saveSettings={save} session={session} refresh={refresh} logOut={logOut} />
}

interface CounterProps {
  settings: PosSettings
  saveSettings: (settings: PosSettings) => Promise<void>
  session: Session
  refresh: () => Promise<void>
  logOut: () => Promise<void>
}

function Counter({ settings, saveSettings, session, refresh, logOut }: CounterProps) {
  const billing = useBilling(settings)
  const dialogs = useDialogs({ billing, settings, session, logOut })
  const { dialog, setDialog, closeDialog, openPayment, openHold, openHeld, openSettings, switchCashier } = dialogs
  const scanRef = useRef<HTMLInputElement>(null)
  const isManager = session.staff?.role === "manager"
  const backupWarning = useBackupWarning(isManager, dialog.kind !== "none")
  const clock = useClockStatus(dialog.kind !== "none")
  useEffect(() => void cacheThumbnails(), [])
  useCounterKeys({ billing, dialog, setDialog, onPay: openPayment, onHold: openHold, onHeld: openHeld, onSwitch: switchCashier, onSettings: openSettings, scanRef })
  // focus always returns to the barcode box, so the scanner keeps working
  useEffect(() => {
    if (dialog.kind === "none") scanRef.current?.focus()
  }, [dialog.kind])

  return (
    <div className="flex h-full flex-col">
      <TopBar
        store={settings.store}
        printer={settings.printer}
        notice={billing.notice}
        blocked={dialog.kind !== "none"}
        heldCount={billing.openBills.held.length}
        onHeld={openHeld}
        onItems={() => setDialog({ kind: "items" })}
        onBills={() => setDialog({ kind: "bills" })}
        cashier={session.staff?.name ?? ""}
        isManager={isManager}
        backupWarning={backupWarning}
        clock={clock}
        onCash={() => setDialog({ kind: "cash" })}
        onSwitch={switchCashier}
        onSettings={openSettings}
        onHelp={() => setDialog({ kind: "help" })}
      />
      <Workspace billing={billing} printer={settings.printer} scanRef={scanRef} setDialog={setDialog} onPay={openPayment} onHold={openHold} onBillMissed={dialogs.billMissed} blocked={dialog.kind !== "none"} />
      {import.meta.env.DEV && <ScannerSimulator />}
      <Dialogs dialog={dialog} isManager={session.staff?.role === "manager"} billing={billing} settings={settings} saveSettings={saveSettings} onPendingAnswer={dialogs.answerPending} onClose={closeDialog} />
      {(dialog.kind === "ask" || dialog.kind === "items") && <AskItem billing={billing} />}
      <MissedDialogs dialog={dialog} billing={billing} onClose={closeDialog} />
      <CounterDialogs dialog={dialog} session={session} billing={billing} refresh={refresh} onSwitch={switchCashier} onOpen={setDialog} onClose={closeDialog} />
    </div>
  )
}
