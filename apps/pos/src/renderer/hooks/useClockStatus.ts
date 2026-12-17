import { useEffect, useState } from "react"
import type { ClockStatus } from "../../shared/clock"
import { pos } from "../lib/api"

const EVERY_MS = 60_000
const FINE: ClockStatus = { problem: null, note: null }

/** For everyone at the counter: the computer's date looks wrong. Checked again after each window, as a bill moves the last date on */
export function useClockStatus(dialogOpen: boolean): ClockStatus {
  const [status, setStatus] = useState(FINE)
  useEffect(() => {
    const check = () => void pos.clockStatus().then(setStatus)
    check()
    const timer = setInterval(check, EVERY_MS)
    return () => clearInterval(timer)
  }, [dialogOpen])
  return status
}
