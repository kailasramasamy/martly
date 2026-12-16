import { useRef, useState } from "react"
import { ipcErrorMessage } from "../../shared/errors"

/** Runs one request at a time, so a double press can't do it twice; a refusal says why on screen. */
export function useAttempt() {
  const running = useRef(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  /** False when it was refused */
  const attempt = async (request: () => Promise<void>): Promise<boolean> => {
    if (running.current) return false
    running.current = true
    setBusy(true)
    setError(null)
    try {
      await request()
      return true
    } catch (err) {
      setError(ipcErrorMessage(err))
      return false
    } finally {
      running.current = false
      setBusy(false)
    }
  }
  return { busy, error, setError, attempt }
}
