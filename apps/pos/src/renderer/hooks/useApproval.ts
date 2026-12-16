import { useState } from "react"
import type { PaymentMethod } from "../../shared/payments"
import { REASONS, type ApprovalKind } from "../../shared/refunds"
import { useAttempt } from "./useAttempt"

/** What the manager approves with: how the money moves, why, and the PIN. One request at a time; a refusal says why on screen. */
export function useApproval(kind: ApprovalKind, usualMethod: PaymentMethod) {
  const [method, setMethod] = useState(usualMethod)
  const [reason, setReason] = useState(REASONS[kind][0])
  const [pin, setPin] = useState("")
  const { busy, error, setError, attempt } = useAttempt()

  /** The PIN approves only what is on screen: changing anything asks for it again. */
  const reset = () => {
    setPin("")
    setError(null)
  }
  return { kind, method, setMethod, reason, setReason, pin, setPin, busy, error, attempt, reset }
}

export type Approval = ReturnType<typeof useApproval>
