import { useCallback, useRef, useState } from "react"
import { ipcErrorMessage } from "../../shared/errors"
import { withDrawerKick } from "../../shared/receipt"
import { pos } from "../lib/api"
import type { Notice } from "./useBilling"

/** One printout, with its own drawer pulse so a fault on one bill never opens the drawer for another */
export interface PrintJob {
  name: string
  /** The bill or refund this is the paper of; a test page has none */
  docId?: string
  drawer: boolean
  /** Printing again after a fault: what F10 repeats stays the latest bill, not this older one */
  retry?: boolean
  /** For the manager's eyes: F10 on the billing screen, where a cashier may be by then, never prints or shows it */
  once?: boolean
  /** Called when its turn comes, and again for a retry: a bill may have been printed in the meantime */
  build: () => Uint8Array | Promise<Uint8Array>
}

/** The last thing printed: shown by the preview printer, and what F10 prints again */
export interface Printout {
  name: string
  docId?: string
  bytes: Uint8Array
  build: PrintJob["build"]
}

/**
 * Prints jobs in order, so a bill saved while the printer is slow waits its turn. A fault becomes a notice
 * (the bill is already saved by then) and the job is kept, so F10 can print what failed.
 */
export function usePrinter(setNotice: (notice: Notice) => void) {
  const [last, setLast] = useState<Printout | null>(null)
  const queue = useRef<Promise<unknown>>(Promise.resolve())
  const waiting = useRef(0)
  const { failed, send } = useSender(setNotice)

  const run = useCallback(async (job: PrintJob): Promise<boolean> => {
    let bytes: Uint8Array
    try {
      bytes = await job.build()
    } catch (err) {
      if (!job.once && !failed.current.some((j) => j.docId === job.docId)) failed.current.push({ ...job, retry: true })
      setNotice({ tone: "error", text: `${job.name}: the receipt couldn't be made. ${ipcErrorMessage(err)}` })
      return false
    }
    const printout = { name: job.name, docId: job.docId, bytes, build: job.build }
    if (!job.once) setLast((latest) => (job.retry && latest ? latest : printout))
    return send(job, bytes)
  }, [failed, send, setNotice])

  /** Resolves to true once the printer has taken it. Never throws: a bill is saved before it prints. */
  const print = useCallback((job: PrintJob): Promise<boolean> => {
    waiting.current++
    const printed = queue.current.then(() => run(job)).finally(() => waiting.current--)
    queue.current = printed
    return printed
  }, [run])

  /** Prints everything that failed; false when there was nothing. */
  const retryFailed = (): boolean => {
    const jobs = failed.current.splice(0)
    jobs.forEach((job) => void print(job))
    return jobs.length > 0
  }
  return { last, setLast, print, retryFailed, isPrinting: () => waiting.current > 0 }
}

/** Hands paper to the printer and keeps the jobs that failed. */
function useSender(setNotice: (notice: Notice) => void) {
  const failed = useRef<PrintJob[]>([])
  const send = useCallback(async (job: PrintJob, bytes: Uint8Array): Promise<boolean> => {
    // the same bill may have failed before: this print replaces that one, including a drawer it still owes
    const earlier = failed.current.find((j) => j.docId !== undefined && j.docId === job.docId)
    const drawer = job.drawer || earlier?.drawer === true
    failed.current = failed.current.filter((j) => j !== earlier)
    try {
      const result = await pos.print(drawer ? withDrawerKick(bytes) : bytes, job.docId)
      if (result === "pending") setNotice({ tone: "error", text: `Check the printer's paper and cable: ${job.name} will print by itself once it's ready` })
      return result === "sent"
    } catch (err) {
      if (job.once) {
        setNotice({ tone: "error", text: `Not printed: ${job.name}. ${ipcErrorMessage(err)}` })
        return false
      }
      failed.current.push({ ...job, drawer, retry: true })
      const names = failed.current.map((j) => j.name).join(", ")
      setNotice({ tone: "error", text: `Not printed: ${names}. ${ipcErrorMessage(err)}. When it's ready, press F10 on the billing screen.` })
      return false
    }
  }, [setNotice])
  return { failed, send }
}
