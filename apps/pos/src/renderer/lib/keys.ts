import type { KeyboardEvent } from "react"

/** For onKeyDown: keys by name act here only, not in the windows around this one; a held key acts once. */
export function keyHandler(keys: Record<string, () => void>) {
  return (e: KeyboardEvent) => {
    if (!(e.key in keys)) return
    e.preventDefault()
    e.stopPropagation()
    if (!e.repeat) keys[e.key]()
  }
}
