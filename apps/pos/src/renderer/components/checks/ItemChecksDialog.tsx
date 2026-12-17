import { useEffect, useRef } from "react"
import { ITEM_CHECKS, type ItemCheck } from "../../../shared/itemChecks"
import { itemId } from "../../../shared/mrp"
import { useItemChecks } from "../../hooks/useItemChecks"
import { keepFocus } from "../../lib/focus"
import { ItemDetails } from "../items/ItemDetails"
import { FixWindow, useFixes } from "../items/fixes"
import { plainButton } from "../Window"
import { CheckTable } from "./CheckTable"
import { CHECKS, useCheckKeys } from "./useCheckKeys"


const ADVICE: Record<ItemCheck, string> = {
  changed: "Change these in Martly too: the next item list from Martly puts Martly's price back.",
  coded: "Add these in Martly too. The counter keeps them until Martly gives the item a barcode.",
  barcode: "Scan the pack to add its barcode here (F8), and add it in Martly too.",
  tax: "Bills can't show the GST of these. Add the rate in Martly.",
  photo: "Add a photo in Martly: the counter gets it with the next item list.",
}

/** What to fix, one list at a time: ← → between the lists and their items, ↑ ↓ within; 1–5 jump to a list; F2 price, F8 barcode as in Items */
export function ItemChecksDialog({ onBack }: { onBack: () => void }) {
  const checks = useItemChecks()
  const { check, list, index, item } = checks
  const { fixing, openFix, fixed, changed, closeFix } = useFixes(item, (product) => checks.reload(itemId(product.id)))
  const { pane, setPane, onKeyDown, scanned } = useCheckKeys(checks, fixing !== null, openFix, onBack)
  const onMenu = pane === "menu"
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!fixing) box.current?.focus() // the keys need focus inside
  }, [fixing])
  return (
    <>
      <div inert={fixing !== null} className="fixed inset-0 z-20 flex items-center justify-center bg-slate-900/50" onMouseDown={keepFocus}>
        <div ref={box} tabIndex={-1} onKeyDown={onKeyDown} className="flex h-[92vh] w-[96vw] max-w-[1500px] flex-col overflow-hidden rounded-2xl bg-white shadow-xl outline-none">
          <h2 className="border-b border-slate-200 px-8 py-5 text-xl font-semibold">Item checks</h2>
          <div className="flex min-h-0 flex-1">
            <CheckMenu check={check} active={onMenu} counts={checks.counts} onChoose={(c) => { checks.choose(c); setPane("menu") }} />
            <div className="flex min-w-0 flex-1 flex-col">
              <p className="border-b border-slate-200 bg-slate-50 px-6 py-3 text-slate-600">{ADVICE[check]}</p>
              {scanned && <p className="bg-amber-100 px-6 py-2 text-amber-900">{scanned}</p>}
              <div className="min-h-0 flex-1 overflow-y-auto px-6 py-3">
                {checks.error && <p className="text-red-600">The list can't be shown: {checks.error}</p>}
                {list && <CheckTable check={check} list={list} index={index} active={!onMenu} onPick={(i) => { checks.setIndex(i); setPane("items") }} />}
              </div>
            </div>
            {item && <ItemDetails key={item.id} item={item} ready onBill={0} onAdd={null} onFix={openFix} />}
          </div>
          <div className="flex items-center justify-between border-t border-slate-200 px-8 py-4">
            <span className="text-sm text-slate-500">← → lists or items · ↑ ↓ move · 1–5 a list · F2 price · F8 barcode · Esc back to the lists, then close</span>
            <button tabIndex={-1} onClick={onBack} className={plainButton}>{onMenu ? "Back (Esc)" : "Back to the lists (Esc)"}</button>
          </div>
        </div>
      </div>
      {fixing && <FixWindow fixing={fixing} onSaved={fixed} onChanged={changed} onClose={closeFix} />}
    </>
  )
}

interface MenuProps {
  check: ItemCheck
  /** ↑ ↓ move here */
  active: boolean
  counts: Record<ItemCheck, number> | null
  onChoose: (check: ItemCheck) => void
}

function CheckMenu({ check, active, counts, onChoose }: MenuProps) {
  return (
    <ul className="w-[250px] shrink-0 space-y-2 border-r border-slate-200 p-4">
      {CHECKS.map((c, i) => (
        <li key={c}>
          <button tabIndex={-1} onClick={() => onChoose(c)} className={`flex w-full items-center gap-3 rounded-xl px-4 py-3 text-left ${c !== check ? "hover:bg-slate-100" : active ? "bg-brand font-semibold text-white" : "bg-brand/10 font-semibold text-brand"}`}>
            <span className={`w-7 rounded-md py-0.5 text-center font-mono text-sm ${c === check && active ? "bg-white/20" : "bg-slate-100 text-slate-700"}`}>{i + 1}</span>
            <span className="flex-1">{ITEM_CHECKS[c]}</span>
            <span className="tabular-nums">{counts?.[c] ?? ""}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}
