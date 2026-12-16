import type { KeyboardEvent } from "react"
import { useSettled } from "./useSettled"

/**
 * Keys for a step whose one button has focus. Enter counts only once the step has been on screen a moment, so a double
 * press on the step before can't confirm this one unread. Space never counts: a barcode can have one in it.
 */
export function useConfirmKeys(onEscape: () => void): (e: KeyboardEvent) => void {
  const isSettled = useSettled()
  return (e) => {
    if (e.key === " " || ((e.key === "Enter" || e.key === "Escape") && !isSettled(e))) e.preventDefault()
    else if (e.key === "Escape") {
      e.preventDefault()
      onEscape()
    }
  }
}
