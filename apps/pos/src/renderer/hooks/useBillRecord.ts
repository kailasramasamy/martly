import { billTotals, lineTotals } from "../../shared/billing"
import { applyDiscounts } from "../../shared/discounts"
import type { BillChangeInput } from "../../shared/counterRecord"
import { ipcErrorMessage } from "../../shared/errors"
import type { CartLine } from "../../shared/types"
import { qtyText } from "../../shared/weight"
import { pos } from "../lib/api"
import type { Notice } from "./useBilling"

/** Keeps what comes off a bill before it is paid in the counter's record, for a manager to look at when the drawer is short */
interface Options {
  lines: CartLine[]
  setQty: (productId: string, qty: number) => void
  clear: () => void
  setNotice: (notice: Notice) => void
}

export function useBillRecord({ lines: unpriced, setQty, clear, setNotice }: Options) {
  // what the customer would have paid: after each item's own discount
  const lines = applyDiscounts(unpriced, null)
  const priced = (line: CartLine) => lines.find((l) => l.product.id === line.product.id) ?? line
  const note = (input: BillChangeInput) =>
    void pos.noteBillChange(input).catch((err: unknown) => setNotice({ tone: "error", text: `Not kept in the counter record: ${ipcErrorMessage(err)}` }))
  /** The line goes down to qty: fewer of it, or none */
  const noteLess = (given: CartLine, qty: number) => {
    const line = priced(given)
    if (qty >= line.qty) return
    const off = { ...line, qty: line.qty - qty }
    note({ kind: qty === 0 ? "removed" : "lowered", what: line.product.name, qtyText: qtyText(line.product, off.qty), amountPaise: lineTotals(off).amountPaise })
  }
  const noteCleared = () => {
    if (lines.length === 0) return
    const totals = billTotals(lines)
    note({ kind: "cleared", what: `${totals.itemCount} ${totals.itemCount === 1 ? "item" : "items"}: ${lines.map((l) => l.product.name).join(", ")}`, qtyText: "", amountPaise: totals.grossPaise })
  }
  /** Delete, or the last one off with − */
  const takeOff = (line: CartLine) => {
    noteLess(line, 0)
    setQty(line.product.id, 0)
  }
  /** F9, confirmed; not a bill that was paid or held */
  const clearBill = () => {
    noteCleared()
    clear()
  }
  return { noteLess, takeOff, clearBill }
}
