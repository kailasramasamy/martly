import { useEffect } from "react"

const KEYS: [string, string][] = [
  ["Scan / type + Enter", "Add item (type a name or last digits of a barcode to search)"],
  ["Scan, then 6 * Enter", "Set the scanned (highlighted) item's quantity to 6 (1–9999)"],
  ["6 * then scan", "Add 6 of the scanned item"],
  ["↑ ↓  PgUp PgDn  Home End", "Move the highlight (↑ ↓ choose in the search list when it's open)"],
  ["+ / −", "One more / one less of the highlighted line"],
  ["Delete", "Remove the highlighted line"],
  ["Space", "Show the highlighted item's photo"],
  ["%", "Discount on the highlighted item: 10% or rupees"],
  ["Esc", "Clear the box, then back to the last scanned item"],
  ["Enter on a red row", "Bill an item that isn't in the list: type its price"],
  ["1.250 * then scan", "Add 1.250 kg of an item sold by weight (without it, the weight is asked for)"],
  ["Enter on a weighed row", "Change its weight"],
  ["1 / 2", "Which MRP is on the pack, when it asks"],
  ["F2", "Go to the barcode box"],
  ["F3 / F4", "Hold this bill for later / bring a held bill back"],
  ["F5", "All items: browse by category or brand, scan to see a price, Enter to add; managers: F2 change price, F3 sell by weight, F4 second MRP, F8 barcodes"],
  ["F6", "Cash drawer: 1 put cash in, 2 take cash out, 3 count it and end the shift; for managers also 5 sales, 6 items to add to the list"],
  ["F7", "Switch cashier: the bill on screen stays"],
  ["F8", "Past bills: find by number, amount or date; print again (F10), return items (F6), undo a return (F4), cancel (F3)"],
  ["F9", "Clear the whole bill"],
  ["F10", "Reprint the last bill"],
  ["F11", "Settings, cashiers, backups (managers only)"],
  ["F12", "Pay: cash, UPI, card or a mix; F8 there for a discount on the whole bill"],
  ["F5 / F6 / F7 (in payment)", "Switch to Cash / UPI / Card"],
  ["Enter (in payment)", "Take the amount; a part leaves the rest due, the last part saves and prints"],
]

/** Every key on the billing screen; F1 or Esc closes it. */
export function HelpDialog({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" && e.key !== "F1") return
      e.preventDefault()
      onClose()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onClose])

  return (
    <div onClick={onClose} className="fixed inset-0 z-20 flex items-center justify-center bg-slate-900/50">
      <div className="w-[640px] rounded-2xl bg-white p-6 shadow-xl">
        <h2 className="mb-4 text-xl font-semibold">Keyboard keys</h2>
        <table className="w-full text-left">
          <tbody>
            {KEYS.map(([key, action]) => (
              <tr key={key} className="border-b border-slate-100">
                <td className="whitespace-nowrap py-2 pr-6 font-mono text-sm font-semibold">{key}</td>
                <td className="py-2 text-slate-600">{action}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-4 text-center text-xs text-slate-400">Press F1 or Esc to close</p>
      </div>
    </div>
  )
}
