import { formatRupees } from "../../shared/billing"
import { buildTestPage } from "../../shared/testPage"
import type { PosSettings } from "../../shared/types"
import { missedText } from "../../shared/unlisted"
import { qtyText } from "../../shared/weight"
import type { useBilling } from "../hooks/useBilling"
import type { Dialog } from "../lib/dialog"
import { rasterizeText } from "../lib/raster"
import { BillsDialog } from "./bills/BillsDialog"
import { ConfirmDialog } from "./ConfirmDialog"
import { HelpDialog } from "./HelpDialog"
import { ChangesDialog } from "./hold/ChangesDialog"
import { HeldDialog } from "./hold/HeldDialog"
import { HoldDialog } from "./hold/HoldDialog"
import { DiscountDialog } from "./DiscountDialog"
import { ImageViewer } from "./ImageViewer"
import { ItemsDialog } from "./items/ItemsDialog"
import { Checkout } from "./payment/Checkout"
import { PendingDialog } from "./refund/PendingDialog"
import { SettingsDialog } from "./settings/SettingsDialog"

interface Props {
  dialog: Dialog
  isManager: boolean
  billing: ReturnType<typeof useBilling>
  settings: PosSettings
  saveSettings: (settings: PosSettings) => Promise<void>
  onPendingAnswer: (moved: boolean) => Promise<void>
  onClose: () => void
}

export function Dialogs({ dialog, isManager, billing, settings, saveSettings, onPendingAnswer, onClose }: Props) {
  const testPrint = async (next: PosSettings) => {
    await saveSettings(next)
    const bytes = buildTestPage(next.printer, rasterizeText)
    await billing.printPage(bytes)
  }
  const confirmAndClose = (action: () => void) => () => {
    action()
    onClose()
  }

  // closing halfway would let a scan in, and the bill it lands on is about to be replaced
  const closeWhenSaved = () => {
    if (!billing.openBills.isBusy()) onClose()
  }

  switch (dialog.kind) {
    case "pay":
      return <Checkout lines={billing.lines} store={settings.store} isManager={isManager} onCancel={onClose} onConfirm={async (payments, extras) => { await billing.checkout(payments, extras); onClose() }} />
    case "settings":
      return <SettingsDialog initial={settings} onClose={onClose} onTestPrint={testPrint} onSave={async (s) => { await saveSettings(s); billing.setNotice({ tone: "info", text: "Settings saved" }); onClose() }} />
    case "items":
      return <ItemsDialog lines={billing.lines} isManager={isManager} covered={billing.question !== undefined} notice={billing.notice} onAdd={billing.add} onPriceChanged={billing.pricesChanged} onClose={onClose} />
    case "bills":
      return <BillsDialog notice={billing.notice} returnDays={settings.store.returnDays} onPrint={billing.printPastBill} onPrintRefund={billing.printRefund} onScan={billing.refuseScan} onClose={onClose} initialSearch={dialog.search} />
    case "hold":
      return <HoldDialog totals={billing.totals} missed={billing.missed} initialNote={billing.openBills.note} onHold={billing.openBills.hold} onClose={closeWhenSaved} />
    case "held":
      return <HeldDialog held={billing.openBills.held} onScreen={billing.totals} missedOnScreen={billing.missed} onResume={billing.openBills.resume} onClose={closeWhenSaved} />
    case "changes":
      return <ChangesDialog changes={billing.openBills.changes} onClose={billing.openBills.dismissChanges} />
    case "pending":
      return <PendingDialog pending={dialog.pending} onAnswer={onPendingAnswer} />
    case "help":
      return <HelpDialog onClose={onClose} />
    case "zoom":
      return <ImageViewer product={dialog.product} onClose={onClose} />
    case "discount":
      return <DiscountDialog line={dialog.line} onSave={(d) => { billing.setDiscount(dialog.line.product.id, d); onClose() }} onCancel={onClose} />
    case "clear":
      return (
        <ConfirmDialog
          title="Clear the whole bill?"
          detail={`${billing.totals.itemCount} items worth ₹${formatRupees(billing.totals.payablePaise)} will be removed.${billing.missed.length > 0 ? ` Also ${missedText(billing.missed)}.` : ""}`}
          confirmLabel="Clear bill"
          onConfirm={confirmAndClose(() => { billing.clearBill(); billing.setNotice(null) })}
          onCancel={onClose}
        />
      )
    case "remove":
      return (
        <ConfirmDialog
          title={`Remove ${dialog.line.product.name}?`}
          detail={`Quantity ${qtyText(dialog.line.product, dialog.line.qty)} will be taken off the bill.`}
          confirmLabel="Remove"
          onConfirm={confirmAndClose(() => billing.takeOff(dialog.line))}
          onCancel={onClose}
        />
      )
    default:
      return null
  }
}
