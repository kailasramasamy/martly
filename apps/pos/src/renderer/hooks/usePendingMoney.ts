import { useEffect, useState } from "react"
import { ipcErrorMessage } from "../../shared/errors"
import type { PendingMoney } from "../../shared/refunds"
import { pos } from "../lib/api"
import type { useBilling } from "./useBilling"

/** Money that was being sent or taken back when the POS stopped. Read at every login; later ones are handled in their own window. */
export function usePendingMoney({ setNotice, printRefund }: Pick<ReturnType<typeof useBilling>, "setNotice" | "printRefund">, staffId: string | undefined) {
  const [pending, setPending] = useState<PendingMoney | null>(null)
  useEffect(() => {
    if (staffId) void pos.pendingMoney().then(setPending, (err: unknown) => setNotice({ tone: "error", text: ipcErrorMessage(err) }))
  }, [setNotice, staffId])

  const answer = async (moved: boolean): Promise<void> => {
    if (!pending) return
    const { request: { input }, invoiceNo } = pending
    if (moved) void printRefund({ id: input.saleId, invoiceNo }, await pos.confirmMoney(), true)
    else {
      await pos.dropMoney()
      setNotice({ tone: "info", text: `Nothing was changed on bill ${invoiceNo}` })
    }
    setPending(null)
  }
  return { pending, answer }
}
