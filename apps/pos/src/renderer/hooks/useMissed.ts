import { useEffect, useRef } from "react"
import { ipcErrorMessage } from "../../shared/errors"
import { pos } from "../lib/api"
import { NO_DIALOG, type Dialog } from "../lib/dialog"
import type { useBilling } from "./useBilling"

/** Dealing with the red rows: payment waits for them (and for items priced above their MRP), and Enter on one bills it. */
export function useMissed(billing: ReturnType<typeof useBilling>, opened: Dialog, setDialog: (dialog: Dialog) => void) {
  const latest = useRef(billing)
  latest.current = billing
  const stopsPayment = opened.kind === "pay" && billing.cannotPay
  // its row went away while the window was on its way
  const isAboutNothing = (opened.kind === "unlisted" || opened.kind === "removeMissed") && !billing.missed.some((m) => m.barcode === opened.barcode)
  const refused = stopsPayment || isAboutNothing
  useEffect(() => {
    if (!refused) return
    setDialog(NO_DIALOG)
    if (stopsPayment) latest.current.pointToProblem()
  }, [refused, stopsPayment, setDialog])

  const running = useRef(false)
  /** Looked up again first: the item may have been added to the list while the bill was on hold, or the lookup itself had failed */
  const billMissed = (barcode: string) => {
    if (running.current) return
    running.current = true
    const bill = async () => {
      await latest.current.scansDone()
      const product = await pos.findByBarcode(barcode)
      if (product) latest.current.billMissed(barcode, product)
      else setDialog({ kind: "unlisted", barcode })
    }
    void bill()
      .catch((err: unknown) => latest.current.setNotice({ tone: "error", text: ipcErrorMessage(err) }))
      .finally(() => (running.current = false))
  }
  return { refused, billMissed }
}
