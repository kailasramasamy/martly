import { useEffect, useRef, useState, type KeyboardEvent } from "react"
import { formatRupees } from "../../../shared/billing"
import { isAboveMrp, secondPack } from "../../../shared/mrp"
import { DEFAULT_SCAN_OPTIONS } from "../../../shared/scanner"
import type { Product } from "../../../shared/types"
import { useScanGuard } from "../../hooks/useScanGuard"
import { plainButton, Window } from "../Window"

interface Props {
  product: Product
  onChoose: (pack: Product) => void
  onClose: () => void
}

/** The same item is on the shelf with two MRPs: 1 or 2 says which pack this is, or ↑ ↓ and Enter. */
export function ChooseMrp({ product, onChoose, onClose }: Props) {
  const packs = [product, secondPack(product)].filter((p) => p !== null)
  const [index, setIndex] = useState(0)
  const [scanned, setScanned] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => box.current?.focus(), [])
  useScanGuard(true, () => setScanned(true))
  // a barcode may have a 1 or 2 in it: a digit only counts when no other key comes right after
  const waiting = useRef<ReturnType<typeof setTimeout>>(undefined)
  const lastKey = useRef(-Infinity)
  useEffect(() => () => clearTimeout(waiting.current), [])
  const onKeyDown = (e: KeyboardEvent) => {
    clearTimeout(waiting.current)
    const alone = e.timeStamp - lastKey.current > DEFAULT_SCAN_OPTIONS.maxGapMs
    lastKey.current = e.timeStamp
    const pack = packs[Number(e.key) - 1] as Product | undefined
    if (e.repeat) e.preventDefault()
    else if (pack && alone) waiting.current = setTimeout(() => onChoose(pack), DEFAULT_SCAN_OPTIONS.maxGapMs)
    else if (e.key === "ArrowUp" || e.key === "ArrowDown") setIndex(1 - index)
    else if (e.key === "Enter") onChoose(packs[index])
    else return
    e.preventDefault()
  }
  return (
    <Window title="Which MRP is on the pack?" keys={{ Escape: onClose }}>
      <div ref={box} tabIndex={-1} onKeyDown={onKeyDown} className="space-y-4 p-8 outline-none">
        <p className="text-xl font-semibold">{product.name}</p>
        {packs.map((pack, i) => (
          <button key={pack.id} data-pack tabIndex={-1} onClick={() => onChoose(pack)} className={`flex w-full items-center gap-4 rounded-xl border-2 px-5 py-4 text-left ${i === index ? "border-brand bg-brand/5" : "border-slate-200 hover:bg-slate-50"}`}>
            <span className="rounded-lg bg-slate-800 px-3 py-1 text-xl font-bold text-white">{i + 1}</span>
            <span className="flex-1 text-2xl font-bold tabular-nums">{pack.mrpPaise === null ? "MRP not known" : `MRP ₹${formatRupees(pack.mrpPaise)}`}</span>
            <span className={`text-lg tabular-nums ${isAboveMrp(pack) ? "font-semibold text-red-600" : "text-slate-600"}`}>{isAboveMrp(pack) && "Above the MRP: "}sells at ₹{formatRupees(pack.pricePaise)}</span>
          </button>
        ))}
        {scanned && <p className="text-red-600">Scan not added. Choose the MRP first, then scan again</p>}
        <button tabIndex={-1} onClick={onClose} className={plainButton}>Cancel (Esc)</button>
      </div>
    </Window>
  )
}
