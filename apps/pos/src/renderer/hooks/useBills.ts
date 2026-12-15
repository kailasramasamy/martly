import { useCallback, useEffect, useState } from "react"
import { ipcErrorMessage } from "../../shared/errors"
import type { BillSummary, SavedBill } from "../../shared/types"
import { pos } from "../lib/api"

const PAUSE_MS = 120

/**
 * The Past bills list for what's typed, and the chosen bill in full. Results remember their search:
 * until they match the box nothing can be chosen or printed, and each new search starts at its first result.
 */
export function useBills(search: string) {
  const [results, setResults] = useState<{ search: string; bills: BillSummary[] } | null>(null)
  const [choice, setChoice] = useState<{ search: string; id: string } | null>(null)
  const [detail, setDetail] = useState<SavedBill | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [version, setVersion] = useState(0)

  useEffect(() => {
    let current = true
    const show = (bills: BillSummary[]) => {
      if (!current) return
      setResults({ search, bills })
      setError(null)
    }
    const fail = (err: unknown) => current && setError(ipcErrorMessage(err))
    const timer = setTimeout(() => void pos.listBills(search).then(show, fail), PAUSE_MS)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [search, version])

  const bills = results?.bills ?? null
  const fresh = results?.search === search
  const chosenId = choice?.search === results?.search ? choice?.id : undefined
  const index = Math.max(0, bills?.findIndex((b) => b.id === chosenId) ?? 0)
  const selectedId = bills?.[index]?.id

  useEffect(() => {
    if (!selectedId) return setDetail(null)
    let current = true
    const fail = (err: unknown) => current && setError(ipcErrorMessage(err))
    void pos.getBill(selectedId).then((bill) => current && setDetail(bill), fail)
    return () => {
      current = false
    }
  }, [selectedId, version])

  return {
    bills,
    index,
    fresh,
    error,
    // only the bill whose details are on screen can be printed
    detail: detail?.id === selectedId ? detail : null,
    choose: (i: number) => {
      if (fresh && bills?.length) setChoice({ search, id: bills[Math.min(bills.length - 1, Math.max(0, i))].id })
    },
    refresh: useCallback(() => setVersion((v) => v + 1), []),
  }
}
