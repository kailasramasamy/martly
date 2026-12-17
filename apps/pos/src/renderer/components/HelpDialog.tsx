import { useEffect } from "react"

type Keys = [string, string][]

interface Group {
  title: string
  keys: Keys
}

/** Three columns: building the bill, paying and the windows, then what the windows hold */
const COLUMNS: Group[][] = [
  [
    {
      title: "Adding items",
      keys: [
        ["Scan", "Add the item"],
        ["Type + Enter", "Search by name or last digits of a barcode"],
        ["6 * then scan", "Add 6 of it"],
        ["Scan, then 6 * Enter", "Make the scanned item 6"],
        ["1.250 * then scan", "1.250 kg of an item sold by weight"],
        ["1 / 2", "Which MRP is on the pack, when it asks"],
        ["Enter on a red row", "Bill an item not in the list: type its price"],
      ],
    },
    {
      title: "The highlighted line",
      keys: [
        ["↑ ↓ PgUp PgDn", "Move the highlight (Home, End: first, last)"],
        ["+ / −", "One more / one less"],
        ["%", "Discount on it: 10% or rupees"],
        ["Delete", "Take it off the bill"],
        ["Enter on a weighed row", "Change its weight"],
        ["Space", "Its photo"],
        ["Esc", "Clear the box, then back to the last scanned item"],
      ],
    },
  ],
  [
    {
      title: "The bill",
      keys: [
        ["F12", "Pay"],
        ["F3", "Hold it for later"],
        ["F4", "Bring a held bill back"],
        ["F9", "Clear the whole bill"],
        ["F10", "Reprint the last bill"],
      ],
    },
    {
      title: "In payment (F12)",
      keys: [
        ["F5 / F6 / F7", "Cash / UPI / Card"],
        ["Enter", "Take the amount: a part leaves the rest due"],
        ["F3", "Customer's phone (or its last 4 digits)"],
        ["F2", "Pay with the customer's points"],
        ["F8", "Discount on the whole bill"],
        ["F4", "Business bill: the buyer's GSTIN"],
      ],
    },
    {
      title: "Windows",
      keys: [
        ["F2", "Customers"],
        ["F5", "All items and prices"],
        ["F6", "Cash, shift, sales"],
        ["F7", "Switch cashier: the bill stays"],
        ["F8", "Past bills"],
        ["F11", "Settings (managers)"],
      ],
    },
  ],
  [
    {
      title: "Past bills (F8)",
      keys: [
        ["Type", "Bill number, amount, date or mobile number"],
        ["F10", "Print again"],
        ["F6", "Return items"],
        ["F4", "Undo a return"],
        ["F3", "Cancel the bill"],
      ],
    },
    {
      title: "Cash (F6)",
      keys: [
        ["1 / 2", "Put cash in / take cash out"],
        ["3", "Count it and end the shift"],
        ["4", "Print the last shift's summary"],
        ["5", "Open the drawer, no sale"],
        ["6 – 9", "Managers: sales, items to add, item checks, counter record"],
      ],
    },
    {
      title: "Customers (F2)",
      keys: [
        ["Enter", "Their bills"],
        ["F3", "Change the name (managers)"],
      ],
    },
    {
      title: "All items (F5), managers",
      keys: [
        ["F2 / F3", "Change price / sell by weight"],
        ["F4 / F8", "Second MRP / barcodes"],
      ],
    },
  ],
]

/** Every key on the billing screen, grouped to fit one screen; F1, Esc or a click closes it. */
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
      <div className="flex max-h-[94vh] w-[1180px] max-w-[96vw] flex-col rounded-2xl bg-white shadow-xl">
        <div className="flex items-baseline justify-between border-b border-slate-200 px-6 py-4">
          <h2 className="text-xl font-semibold">Keyboard keys</h2>
          <span className="text-sm text-slate-400">F1 or Esc to close</span>
        </div>
        <div className="grid grid-cols-3 gap-6 overflow-y-auto px-6 py-3">
          {COLUMNS.map((groups, i) => (
            <div key={i} className="space-y-3">
              {groups.map((g) => <KeyGroup key={g.title} group={g} />)}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function KeyGroup({ group }: { group: Group }) {
  return (
    <section>
      <h3 className="mb-1 text-xs font-bold uppercase tracking-wide text-brand">{group.title}</h3>
      <dl className="text-sm">
        {group.keys.map(([key, action]) => (
          <div key={key} className="flex gap-3 border-b border-slate-100 py-0.5">
            <dt className="w-32 shrink-0 font-mono text-xs font-semibold leading-5">{key}</dt>
            <dd className="leading-5 text-slate-600">{action}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
