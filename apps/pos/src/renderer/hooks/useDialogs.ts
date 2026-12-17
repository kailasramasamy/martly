import { useCallback, useEffect, useState } from "react"
import type { Session } from "../../shared/cash"
import { settingsProblem } from "../../shared/settings"
import type { PosSettings } from "../../shared/types"
import { NO_DIALOG, topDialog, type Dialog } from "../lib/dialog"
import type { useBilling } from "./useBilling"
import { useMissed } from "./useMissed"
import { usePendingMoney } from "./usePendingMoney"

interface Options {
  billing: ReturnType<typeof useBilling>
  settings: PosSettings
  session: Session
  logOut: () => Promise<void>
}

/** Which window is open over the billing screen, and the ways to open each. */
export function useDialogs({ billing, settings, session, logOut }: Options) {
  const [opened, setDialog] = useState<Dialog>(NO_DIALOG)
  const money = usePendingMoney(billing, session.staff?.id)
  const { refused, billMissed } = useMissed(billing, opened, setDialog)
  const dialog = topDialog({ session, pending: money.pending, hasChanges: billing.openBills.changes.length > 0, asking: billing.question !== undefined, opened: refused ? NO_DIALOG : opened })
  const closeDialog = useCallback(() => setDialog(NO_DIALOG), [])
  const isManager = session.staff?.role === "manager"
  // a counter that can't bill yet (no counter code) starts in Settings
  const needsSetup = isManager && settingsProblem(settings) !== null
  useEffect(() => {
    if (needsSetup) setDialog({ kind: "settings" })
  }, [needsSetup])

  // these act on the whole bill, so they wait for a scan that is still being looked up
  const openAfterScans = (kind: "pay" | "hold" | "held") => () => void billing.scansDone().then(() => setDialog({ kind }))
  return {
    dialog, setDialog, closeDialog, billMissed, answerPending: money.answer,
    openPayment: openAfterScans("pay"),
    openHold: openAfterScans("hold"),
    openHeld: openAfterScans("held"),
    openSettings: () => (isManager ? setDialog({ kind: "settings" }) : billing.setNotice({ tone: "error", text: "Settings are for managers: switch with F7" })),
    switchCashier: () => void billing.scansDone().then(logOut).then(closeDialog),
  }
}
