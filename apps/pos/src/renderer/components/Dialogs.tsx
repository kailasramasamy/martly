import { formatRupees } from "../../shared/billing"
import { buildTestPage } from "../../shared/testPage"
import type { PosSettings } from "../../shared/types"
import type { useBilling } from "../hooks/useBilling"
import type { Dialog } from "../lib/dialog"
import { rasterizeText } from "../lib/raster"
import { BillsDialog } from "./bills/BillsDialog"
import { ConfirmDialog } from "./ConfirmDialog"
import { HelpDialog } from "./HelpDialog"
import { ImageViewer } from "./ImageViewer"
import { PaymentDialog } from "./payment/PaymentDialog"
import { SettingsDialog } from "./SettingsDialog"

interface Props {
  dialog: Dialog
  billing: ReturnType<typeof useBilling>
  settings: PosSettings
  saveSettings: (settings: PosSettings) => Promise<void>
  onClose: () => void
}

export function Dialogs({ dialog, billing, settings, saveSettings, onClose }: Props) {
  const testPrint = async (next: PosSettings) => {
    await saveSettings(next)
    const bytes = buildTestPage(next.printer, rasterizeText)
    await billing.printPage(bytes)
  }
  const confirmAndClose = (action: () => void) => () => {
    action()
    onClose()
  }

  switch (dialog.kind) {
    case "pay":
      return <PaymentDialog payablePaise={billing.totals.payablePaise} store={settings.store} onCancel={onClose} onConfirm={async (payments) => { await billing.checkout(payments); onClose() }} />
    case "settings":
      return <SettingsDialog initial={settings} onClose={onClose} onTestPrint={testPrint} onSave={async (s) => { await saveSettings(s); onClose() }} />
    case "bills":
      return <BillsDialog notice={billing.notice} onPrint={billing.printPastBill} onClose={onClose} />
    case "help":
      return <HelpDialog onClose={onClose} />
    case "zoom":
      return <ImageViewer product={dialog.product} onClose={onClose} />
    case "clear":
      return (
        <ConfirmDialog
          title="Clear the whole bill?"
          detail={`${billing.totals.itemCount} items worth ₹${formatRupees(billing.totals.payablePaise)} will be removed.`}
          confirmLabel="Clear bill"
          onConfirm={confirmAndClose(billing.clear)}
          onCancel={onClose}
        />
      )
    case "remove":
      return (
        <ConfirmDialog
          title={`Remove ${dialog.line.product.name}?`}
          detail={`Quantity ${dialog.line.qty} will be taken off the bill.`}
          confirmLabel="Remove"
          onConfirm={confirmAndClose(() => billing.setQty(dialog.line.product.id, 0))}
          onCancel={onClose}
        />
      )
    default:
      return null
  }
}
