import { useEffect, useRef } from "react"
import { createScanDetector } from "../../shared/scanner"

/**
 * Catches barcode scans anywhere on screen (scanner acts as a USB keyboard).
 * Ignored while typing in an input: the scan box handles its own Enter.
 */
export function useScanner(onScan: (barcode: string) => unknown, enabled: boolean): void {
  const handler = useRef(onScan)
  handler.current = onScan

  useEffect(() => {
    if (!enabled) return
    const detector = createScanDetector()
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return
      const code = detector.push(e.key, e.timeStamp)
      if (code) {
        e.preventDefault()
        handler.current(code)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [enabled])
}
