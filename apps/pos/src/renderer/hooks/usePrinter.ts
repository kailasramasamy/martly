import { useCallback, useRef, useState } from "react"
import { ipcErrorMessage } from "../../shared/errors"
import { withDrawerKick } from "../../shared/receipt"
import { pos } from "../lib/api"
import type { Notice } from "./useBilling"

/** One printout, with its own drawer pulse so a fault on one bill never opens the drawer for another */
export interface PrintJob {
  name: string
  bytes: Uint8Array
  drawer: boolean
}

/**
 * Prints jobs in order, so a bill saved while the printer is slow waits its turn. A fault becomes a notice
 * (the bill is already saved by then) and the job is kept: F10 prints what failed, or else the last bill again.
 */
export function usePrinter(setNotice: (notice: Notice) => void) {
  const [receipt, setReceipt] = useState<Uint8Array | null>(null)
  const queue = useRef(Promise.resolve())
  const waiting = useRef(0)
  const failed = useRef<PrintJob[]>([])

  const send = useCallback(async (job: PrintJob) => {
    try {
      const result = await pos.print(job.drawer ? withDrawerKick(job.bytes) : job.bytes)
      if (result === "pending") setNotice({ tone: "error", text: `Check the printer's paper and cable: ${job.name} will print by itself once it's ready` })
    } catch (err) {
      failed.current.push(job)
      const names = failed.current.map((j) => j.name).join(", ")
      setNotice({ tone: "error", text: `Not printed: ${names}. ${ipcErrorMessage(err)}. Press F10 when it's ready.` })
    } finally {
      waiting.current--
    }
  }, [setNotice])

  const print = useCallback((job: PrintJob): Promise<void> => {
    waiting.current++
    queue.current = queue.current.then(() => send(job))
    return queue.current
  }, [send])

  /** Makes and prints the receipt of a bill that is already saved, so nothing here may fail the sale. */
  const printBill = useCallback((name: string, build: () => Uint8Array, drawer: boolean) => {
    setReceipt(null)
    try {
      const bytes = build()
      setReceipt(bytes)
      void print({ name, bytes, drawer })
    } catch (err) {
      setNotice({ tone: "error", text: `${name} is saved, but its receipt couldn't be made: ${ipcErrorMessage(err)}` })
    }
  }, [print, setNotice])

  const reprint = () => {
    if (waiting.current > 0) return setNotice({ tone: "info", text: "Still printing…" })
    const unprinted = failed.current.splice(0)
    if (unprinted.length > 0) unprinted.forEach((job) => void print(job))
    else if (receipt) void print({ name: "Last bill", bytes: receipt, drawer: false })
  }

  return { receipt, setReceipt, print, printBill, reprint }
}
