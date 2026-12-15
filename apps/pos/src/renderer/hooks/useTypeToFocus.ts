import { useEffect, useRef, type RefObject } from "react"

/**
 * When nothing has focus, typing a letter or digit puts it in the barcode box, so the keyboard
 * is never dead after a click elsewhere. Cart keys (+, −, Space, arrows) are left alone.
 */
export function useTypeToFocus(scanRef: RefObject<HTMLInputElement | null>, enabled: boolean): void {
  const active = useRef(enabled)
  active.current = enabled

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const box = scanRef.current
      if (!active.current || !box || e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey) return
      if (e.target instanceof HTMLInputElement || !/^[\p{L}\p{N}*]$/u.test(e.key)) return
      // focusing during keydown makes the browser type this key into the box
      box.focus()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [scanRef])
}
