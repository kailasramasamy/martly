import { useCallback, useEffect, useRef, useState } from "react"
import { ipcErrorMessage } from "../../shared/errors"
import type { CartLine, HeldBill, OpenBill, RestoredBill } from "../../shared/types"
import { missedText, type MissedScan } from "../../shared/unlisted"
import { pos } from "../lib/api"
import type { Notice } from "./useBilling"

interface Options {
  lines: CartLine[]
  missed: MissedScan[]
  clear: () => void
  restore: (lines: CartLine[], missed: MissedScan[]) => void
  setNotice: (notice: Notice) => void
}

const toOpenBill = (lines: CartLine[], missed: MissedScan[]): OpenBill => ({
  lines: lines.map(({ product, qty, discount }) => ({ productId: product.id, name: product.name, qty, pricePaise: product.pricePaise, byWeight: product.byWeight, ...(discount ? { discount } : {}) })),
  missed,
})

/** "3 items, 1 item not billed" */
const contents = ({ itemCount, missed }: RestoredBill) => [`${itemCount} ${itemCount === 1 ? "item" : "items"}`, ...(missed.length > 0 ? [missedText(missed)] : [])].join(", ")
const cannotRead = (what: string) => (err: unknown): Notice => ({ tone: "error", text: `${what} can't be read: ${ipcErrorMessage(err)}` })

/**
 * Bills that aren't paid yet. The one on screen is saved after every change and comes back after a power
 * cut; others can be held while the next customer is served.
 */
export function useOpenBills({ lines, missed, clear, restore, setNotice }: Options) {
  const { recover, bringBack, note, changes, dismissChanges } = useCurrentBill({ lines, missed, restore, setNotice })
  const { held, loadHeld, hold, resume, isBusy } = useHeldBills({ lines, missed, clear, bringBack, setNotice })

  useEffect(() => {
    let current = true
    const isCurrent = () => current
    // read one by one, so trouble with one never costs the others; all they have to say goes in one notice
    void Promise.all([unprintedReminder(), recover(isCurrent), loadHeld()]).then((notices) => {
      const found = notices.filter((n) => n !== null)
      if (!current || found.length === 0) return
      setNotice({ tone: found.some((n) => n.tone === "error") ? "error" : "info", text: found.map((n) => n.text).join(" ") })
    })
    return () => {
      current = false
    }
  }, [recover, loadHeld, setNotice])

  return { held, hold, resume, isBusy, note, changes, dismissChanges }
}

function unprintedReminder(): Promise<Notice | null> {
  return pos.unprintedBills().then(
    (numbers) => (numbers.length > 0 ? { tone: "error", text: `Not printed: ${numbers.join(", ")}. Press F8 to print.` } : null),
    cannotRead("Unprinted bills"),
  )
}

/** Keeps the bill on screen safe from a power cut. */
function useCurrentBill({ lines, missed, restore, setNotice }: Omit<Options, "clear">) {
  const empty = lines.length === 0 && missed.length === 0
  /** What's different about a bill that was brought back; shown until the cashier has read it */
  const [changes, setChanges] = useState<string[]>([])
  /** The note it was held with, offered again if it goes back on hold */
  const [note, setNote] = useState("")
  // nothing is saved before the last bill has been read, or the empty screen would overwrite it;
  // one that can't be read is left alone until the next bill begins
  const [saving, setSaving] = useState<"off" | "from next item" | "on">("off")

  const bringBack = useCallback((bill: RestoredBill) => {
    restore(bill.lines, bill.missed)
    setChanges(bill.changes)
    setNote(bill.note ?? "")
  }, [restore])

  const recover = useCallback((isCurrent: () => boolean): Promise<Notice | null> => {
    const read = (bill: RestoredBill | null): Notice | null => {
      if (!isCurrent()) return null
      setSaving("on")
      if (!bill) return null
      bringBack(bill)
      return bill.itemCount > 0 || bill.missed.length > 0 ? { tone: "info", text: `Unfinished bill restored (${contents(bill)}). Check it wasn't already paid.` } : null
    }
    return pos.loadCurrentBill().then(read, (err) => {
      if (isCurrent()) setSaving("from next item")
      return cannotRead("The unfinished bill")(err)
    })
  }, [bringBack])

  useEffect(() => {
    // until the changes are read the saved bill keeps its old prices, so another power cut shows them again
    if (saving === "off" || changes.length > 0) return
    if (saving === "from next item") return empty ? undefined : setSaving("on")
    const fail = (err: unknown) => setNotice({ tone: "error", text: `A power cut would lose this bill, it can't be saved: ${ipcErrorMessage(err)}` })
    void pos.saveCurrentBill(toOpenBill(lines, missed)).catch(fail)
  }, [lines, missed, empty, saving, changes, setNotice])

  useEffect(() => {
    if (empty) setNote("")
  }, [empty])

  return { recover, bringBack, note, changes, dismissChanges: useCallback(() => setChanges([]), []) }
}

interface HeldOptions extends Omit<Options, "restore"> {
  bringBack: (bill: RestoredBill) => void
}

function useHeldBills({ lines, missed, clear, bringBack, setNotice }: HeldOptions) {
  const [held, setHeld] = useState<HeldBill[]>([])
  const running = useRef<Promise<void> | null>(null)
  const loadHeld = useCallback((): Promise<Notice | null> => pos.listHeldBills().then((bills) => {
    setHeld(bills)
    return null
  }, cannotRead("Held bills")), [])

  const run = async (action: () => Promise<Notice>): Promise<void> => {
    try {
      setNotice(await action())
    } catch (err) {
      setNotice({ tone: "error", text: ipcErrorMessage(err) })
    }
    const problem = await loadHeld()
    if (problem) setNotice(problem)
  }
  /** One at a time: a second Enter waits for the first, so a bill is never held twice and the window stays until it's done. */
  const once = (action: () => Promise<Notice>): Promise<void> => {
    running.current ??= run(action).finally(() => (running.current = null))
    return running.current
  }
  const hold = (note: string) => once(async () => {
    await pos.holdBill(toOpenBill(lines, missed), note)
    clear()
    return { tone: "info", text: "Bill on hold. Press F4 to bring it back." }
  })
  const resume = (id: string) => once(async () => {
    const bill = await pos.resumeHeldBill(id, toOpenBill(lines, missed))
    if (!bill) return { tone: "error", text: "That bill is no longer on hold" }
    // together, so the empty screen in between is never saved over the bill that came back
    clear()
    bringBack(bill)
    return { tone: "info", text: `Held bill is back (${contents(bill)})${lines.length + missed.length > 0 ? ". The other one is on hold." : ""}` }
  })
  return { held, loadHeld, hold, resume, isBusy: () => running.current !== null }
}
