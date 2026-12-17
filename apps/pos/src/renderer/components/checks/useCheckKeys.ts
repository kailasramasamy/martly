import { useState, type KeyboardEvent } from "react"
import { ITEM_CHECKS, type ItemCheck } from "../../../shared/itemChecks"
import type { useItemChecks } from "../../hooks/useItemChecks"
import { useLoneKeys } from "../../hooks/useLoneKeys"
import { useScanGuard } from "../../hooks/useScanGuard"
import { FIX_KEYS, type FixWhat } from "../items/fixes"

export const CHECKS = Object.keys(ITEM_CHECKS) as ItemCheck[]
const PAGE_ROWS = 10

/** ← → between the lists and their items, ↑ ↓ within, 1–5 a list, F-keys fix; a scan's keys do none of these */
export function useCheckKeys(checks: ReturnType<typeof useItemChecks>, fixing: boolean, openFix: (what: FixWhat) => () => void, onBack: () => void) {
  const { check, move } = checks
  const [pane, setPane] = useState<"menu" | "items">("menu")
  const [scanned, setScanned] = useState<string | null>(null)
  useScanGuard(!fixing, (code) => setScanned(`Scan of ${code} not used: choose the item, then F8 to give it this barcode`))
  const onMenu = pane === "menu"
  const step = (by: number) => (onMenu ? checks.choose(CHECKS[(CHECKS.indexOf(check) + by + CHECKS.length) % CHECKS.length]) : move(by))
  const keys: Record<string, () => void> = {
    Escape: onMenu ? onBack : () => setPane("menu"), ArrowUp: () => step(-1), ArrowDown: () => step(1), PageUp: () => move(-PAGE_ROWS), PageDown: () => move(PAGE_ROWS),
    ArrowLeft: () => setPane("menu"), ArrowRight: () => setPane("items"), Enter: () => setPane("items"),
    ...Object.fromEntries(Object.entries(FIX_KEYS).map(([key, what]) => [key, openFix(what)])),
  }
  // a scan is a burst of digits: only a number pressed on its own chooses a list
  const onNumber = useLoneKeys(Object.fromEntries(CHECKS.map((c, i) => [String(i + 1), () => { checks.choose(c); setPane("menu") }])))
  const onKeyDown = (e: KeyboardEvent) => {
    setScanned(null)
    onNumber(e)
    if (!(e.key in keys)) return
    e.preventDefault()
    if (!e.repeat) keys[e.key]()
  }
  return { pane, setPane, onKeyDown, scanned }
}
