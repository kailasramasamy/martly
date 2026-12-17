import { useEffect, useRef } from "react"
import type { MissedScan } from "../../shared/unlisted"
import { QtyStepper } from "./QtyStepper"

interface Props {
  missed: MissedScan
  highlighted: boolean
  pendingQty: number | null
  onChangeQty: (barcode: string, delta: number) => void
  onBill: (barcode: string) => void
}

/** A scan that found no item: red until it's billed (Enter) or removed (Delete). */
export function MissedRow({ missed: { barcode, qty }, highlighted, pendingQty, onChangeQty, onBill }: Props) {
  const row = useRef<HTMLTableRowElement>(null)
  useEffect(() => {
    if (highlighted) row.current?.scrollIntoView({ block: "nearest" })
  }, [highlighted, qty])
  return (
    <tr ref={row} data-missed className={`scroll-mt-10 border-b border-red-200 ${highlighted ? "bg-red-100 shadow-[inset_4px_0_0_#dc2626]" : "bg-red-50"}`}>
      <td className="px-4 py-3 text-center text-xl font-bold text-red-600">!</td>
      <td className="px-4 py-3" colSpan={2}>
        <div className="font-semibold text-red-700">Not billed: {barcode}</div>
        <div className="text-sm text-red-600">Not in the list. Enter: type its price · Delete: remove</div>
      </td>
      <td className="px-4 py-3"><QtyStepper qty={qty} pending={pendingQty} onChange={(delta) => onChangeQty(barcode, delta)} /></td>
      <td className="px-4 py-3 text-right">
        <button tabIndex={-1} onClick={() => onBill(barcode)} className="whitespace-nowrap rounded-lg bg-red-600 px-3 py-2 font-semibold text-white hover:bg-red-700">Bill it</button>
      </td>
    </tr>
  )
}
