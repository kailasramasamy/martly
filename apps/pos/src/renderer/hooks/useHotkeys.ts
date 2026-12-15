import { useEffect, useRef } from "react"

/** Function-key shortcuts (F1–F12) that work even while an input has focus. */
export function useHotkeys(bindings: Record<string, () => unknown>): void {
  const current = useRef(bindings)
  current.current = bindings

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const action = current.current[e.key]
      // a dialog that used the key already (F8 closing Past bills) must not trigger it again here
      if (!action || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return // Alt+F4 closes the app
      e.preventDefault()
      // a held key acts once: F10 must not print a pile of receipts
      if (!e.repeat) action()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])
}
