import type { Session } from "../../shared/cash"
import { ipcErrorMessage } from "../../shared/errors"
import type { useBilling } from "../hooks/useBilling"
import { pos } from "../lib/api"
import type { Dialog } from "../lib/dialog"
import { CashDialog } from "./cash/CashDialog"
import { CloseDialog } from "./cash/CloseDialog"
import { OpeningDialog } from "./cash/OpeningDialog"
import { SalesDialog } from "./sales/SalesDialog"
import { FirstManager } from "./staff/FirstManager"
import { ItemChecksDialog } from "./checks/ItemChecksDialog"
import { RecordDialog } from "./record/RecordDialog"
import { CustomersDialog } from "./customers/CustomersDialog"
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
  const openSales = () => onOpen({ kind: "sales" })
  /** Paper asked for again: `print` for each one found, unless some is still on its way */
  const printAgain = <T,>(find: () => Promise<T[]>, print: (found: T) => Promise<void>, none: string) => () =>
    void find().then(
      (found) => {
        if (billing.refuseIfPrinting()) return
        if (found.length === 0) billing.setNotice({ tone: "info", text: none })
        found.forEach((one) => void print(one))
      },
      (err: unknown) => billing.setNotice({ tone: "error", text: ipcErrorMessage(err) }),
    )
  const printLast = printAgain(pos.shiftsToPrint, billing.printShift, "No shift has been closed on this counter yet")
  const printSlips = printAgain(pos.slipsToPrint, (slip) => billing.printMovement(slip, false), "No cash was put in or taken out yet")
  if (dialog.kind === "login") return session.isNew ? <FirstManager hadPin={session.hadPin} onDone={refresh} /> : <LoginDialog session={session} onDone={refresh} />
  if (dialog.kind === "opening" && staff) {
    return <OpeningDialog staff={staff} onDone={refresh} onOpenDrawer={() => billing.openDrawer("start")} onSwitch={onSwitch} onSettings={() => onOpen({ kind: "settings" })} onSales={openSales} />
  }
  if (dialog.kind === "itemChecks") return <ItemChecksDialog onBack={() => onOpen({ kind: "cash" })} />
  if (dialog.kind === "record") return <RecordDialog onBack={() => onOpen({ kind: "cash" })} />
  if (dialog.kind === "customers") return <CustomersDialog isManager={staff?.role === "manager"} onBills={(search) => onOpen({ kind: "bills", search })} onClose={onClose} />
  if (dialog.kind === "sales") return <SalesDialog notice={billing.notice} onPrint={billing.printSales} onClose={onClose} />
  if (dialog.kind === "cash" && shift) {
    return <CashDialog shift={shift} onMoved={(m) => void billing.printMovement(m, true)} onCount={() => onOpen({ kind: "close" })} onPrintLast={printLast} onPrintSlips={printSlips} onSales={staff?.role === "manager" ? openSales : null} onUnlisted={staff?.role === "manager" ? () => onOpen({ kind: "unlistedList" }) : null} onChecks={staff?.role === "manager" ? () => onOpen({ kind: "itemChecks" }) : null}
      onRecord={staff?.role === "manager" ? () => onOpen({ kind: "record" }) : null} onNoSale={billing.openNoSale} isManager={staff?.role === "manager"} onClose={onClose} />
  }
  if (dialog.kind === "close" && shift) {
    return (
      <CloseDialog shift={shift} forced={mustClose} onClosed={(report) => void billing.printShift(report)} onOpenDrawer={() => billing.openDrawer("count")} onSwitch={onSwitch} onCancel={() => void refresh().then(() => onOpen({ kind: "cash" }))}
        onDone={() => void refresh().then(onClose)} />
    )
  }
  return null
}
