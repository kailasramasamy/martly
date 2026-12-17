import type { useBilling } from "../../hooks/useBilling"
import type { Dialog } from "../../lib/dialog"
import { ConfirmDialog } from "../ConfirmDialog"
import { UnlistedDialog } from "./UnlistedDialog"
import { UnlistedList } from "./UnlistedList"

interface Props {
  dialog: Dialog
  billing: ReturnType<typeof useBilling>
  onClose: () => void
}

/** The windows about items that aren't in the shop's list. */
export function MissedDialogs({ dialog, billing, onClose }: Props) {
  if (dialog.kind === "unlistedList") return <UnlistedList onClose={onClose} />
  if (dialog.kind !== "unlisted" && dialog.kind !== "removeMissed") return null
  const { barcode } = dialog
  const missed = billing.missed.find((m) => m.barcode === barcode)
  if (!missed) return null
  if (dialog.kind === "unlisted") {
    return <UnlistedDialog missed={missed} onAdded={(product) => { billing.billMissed(barcode, product); onClose() }} onClose={onClose} />
  }
  return (
    <ConfirmDialog
      title={`Remove ${barcode}?`}
      detail={`It was never billed (quantity ${missed.qty}). Remove it only if the customer isn't taking it.`}
      confirmLabel="Remove"
      onConfirm={() => { billing.setMissed(barcode, 0); billing.setNotice(null); onClose() }}
      onCancel={onClose}
    />
  )
}
