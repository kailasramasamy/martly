import { useEffect, useState } from "react"
import { ipcErrorMessage } from "../../shared/errors"
import type { Days, SalesReport } from "../../shared/salesReport"
import { pos } from "../lib/api"

/** The figures for the chosen days; null until they're here, so one period's are never shown under another's name. */
export function useSalesReport(days: Days) {
  const [report, setReport] = useState<SalesReport | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let latest = true
    setReport(null)
    setError(null)
    pos.salesReport(days).then(
      (found) => latest && setReport(found),
      (err: unknown) => latest && setError(ipcErrorMessage(err)),
    )
    return () => {
      latest = false
    }
  }, [days])
  return { report, error }
}
