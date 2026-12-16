import type { Session } from "../../shared/cash"
import { ipcErrorMessage } from "../../shared/errors"
import type { useBilling } from "../hooks/useBilling"
import { pos } from "../lib/api"
import type { Dialog } from "../lib/dialog"
import { CashDialog } from "./cash/CashDialog"
import { CloseDialog } from "./cash/CloseDialog"
import { OpeningDialog } from "./cash/OpeningDialog"
import { FirstManager } from "./staff/FirstManager"
import { LoginDialog } from "./staff/LoginDialog"

interface Props {
  dialog: Dialog
  session: Session
  billing: ReturnType<typeof useBilling>
  refresh: () => Promise<void>
  onSwitch: () => void
  onOpen: (dialog: Dialog) => void
  onClose: () => void
}

/** The windows about who is at the counter and the cash in the drawer. */
export function CounterDialogs({ dialog, session, billing, refresh, onSwitch, onOpen, onClose }: Props) {
  const { staff, shift, mustClose } = session
  const printLast = () =>
    void pos.shiftsToPrint().then(
      (reports) => (reports.length > 0 ? reports.forEach((report) => void billing.printShift(report)) : billing.setNotice({ tone: "info", text: "No shift has been closed on this counter yet" })),
      (err: unknown) => billing.setNotice({ tone: "error", text: ipcErrorMessage(err) }),
    )
  if (dialog.kind === "login") return session.isNew ? <FirstManager hadPin={session.hadPin} onDone={refresh} /> : <LoginDialog session={session} onDone={refresh} />
  if (dialog.kind === "opening" && staff) {
    return <OpeningDialog staff={staff} onDone={refresh} onOpenDrawer={billing.openDrawer} onSwitch={onSwitch} onSettings={() => onOpen({ kind: "settings" })} />
  }
  if (dialog.kind === "cash" && shift) {
    return <CashDialog shift={shift} onMoved={(m) => void billing.printMovement(m)} onCount={() => onOpen({ kind: "close" })} onPrintLast={printLast} onClose={onClose} />
  }
  if (dialog.kind === "close" && shift) {
    return (
      <CloseDialog shift={shift} forced={mustClose} onClosed={(report) => void billing.printShift(report)} onOpenDrawer={billing.openDrawer} onSwitch={onSwitch} onCancel={() => void refresh().then(() => onOpen({ kind: "cash" }))}
        onDone={() => void refresh().then(onClose)} />
    )
  }
  return null
}
