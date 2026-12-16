import { useEffect, useRef, type KeyboardEvent } from "react"

const ALONE_MS = 100

/** Letter and number keys that choose something at once. A scan is a burst of keys and may have any of them in it, so only a key pressed on its own counts. */
export function useLoneKeys(keys: Record<string, () => void>): (e: KeyboardEvent) => void {
  const latest = useRef(keys)
  latest.current = keys
  const pressed = useRef({ last: -Infinity, timer: 0 })
  useEffect(() => () => window.clearTimeout(pressed.current.timer), [])
  return (e) => {
    const alone = e.timeStamp - pressed.current.last > ALONE_MS
    pressed.current.last = e.timeStamp
    window.clearTimeout(pressed.current.timer)
    const key = e.key.toLowerCase()
    if (!(key in latest.current)) return
    e.preventDefault()
    if (alone && !e.repeat) pressed.current.timer = window.setTimeout(() => latest.current[key](), ALONE_MS)
  }
}
