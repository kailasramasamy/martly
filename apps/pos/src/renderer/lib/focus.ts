import type { MouseEvent } from "react"

/** For onMouseDown: clicks (except on text fields) leave focus where it is, so keys and scans keep working. */
export function keepFocus(e: MouseEvent): void {
  if (!(e.target instanceof HTMLInputElement)) e.preventDefault()
}
