import { useEffect, useRef } from "react"
import { createScanDetector } from "../../shared/scanner"

/**
 * While a dialog is open a scan must not act on it: the scanner ends with Enter, which would save a
 * payment or confirm a question. Runs before any other key handler and drops that Enter.
 */
export function useScanGuard(enabled: boolean, onBlocked: (code: string) => void): void {
  const handler = useRef(onBlocked)
  handler.current = onBlocked

  useEffect(() => {
    if (!enabled) return
    const detector = createScanDetector()
    const onKey = (e: KeyboardEvent) => {
      const code = detector.push(e.key, e.timeStamp)
      if (!code) return
      e.preventDefault()
      e.stopPropagation()
      handler.current(code)
    }
    window.addEventListener("keydown", onKey, true)
    return () => window.removeEventListener("keydown", onKey, true)
  }, [enabled])
}
