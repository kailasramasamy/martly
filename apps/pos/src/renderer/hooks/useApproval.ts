import { useEffect, useState } from "react"
import { ipcErrorMessage } from "../../shared/errors"
import type { PaymentMethod } from "../../shared/payments"
import { REASONS, type ApprovalKind } from "../../shared/refunds"
import { pos } from "../lib/api"

/** What the manager approves with: how the money moves, why, and the PIN. One request at a time; a refusal says why on screen. */
export function useApproval(kind: ApprovalKind, usualMethod: PaymentMethod) {
  const [method, setMethod] = useState(usualMethod)
  const [reason, setReason] = useState(REASONS[kind][0])
  const [pin, setPin] = useState("")
  const [pinReady, setPinReady] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    void pos.hasPin().then(setPinReady, (err: unknown) => setError(ipcErrorMessage(err)))
  }, [])

  /** False when it was refused */
  const attempt = async (request: () => Promise<void>): Promise<boolean> => {
    if (busy) return false
    setBusy(true)
    setError(null)
    try {
      await request()
      return true
    } catch (err) {
      setError(ipcErrorMessage(err))
      return false
    } finally {
      setBusy(false)
    }
  }
  /** The PIN approves only what is on screen: changing anything asks for it again. */
  const reset = () => {
    setPin("")
    setError(null)
  }
  return { kind, method, setMethod, reason, setReason, pin, setPin, pinReady, busy, error, attempt, reset }
}

export type Approval = ReturnType<typeof useApproval>
