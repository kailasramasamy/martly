import { useRef, useState } from "react"

/** About one item, so each press of an arrow shows the next one */
const ROW_PX = 60

/**
 * A list of bills beside the chosen one's items. Tab chooses which of the two the up and down keys move in:
 * the list changes bill, the items scroll. `moveList` moves the list by so many rows.
 */
export function usePanes(moveList: (by: number) => void) {
  const [active, setActive] = useState<"list" | "items">("list")
  const itemsRef = useRef<HTMLDivElement>(null)
  return {
    itemsActive: active === "items",
    itemsRef,
    toList: () => setActive("list"),
    toggle: () => setActive(active === "list" ? "items" : "list"),
    move: (by: number) => (active === "list" ? moveList(by) : itemsRef.current?.scrollBy({ top: by * ROW_PX })),
  }
}
