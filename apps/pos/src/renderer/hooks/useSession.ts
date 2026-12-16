import { useCallback, useEffect, useState } from "react"
import type { Session } from "../../shared/cash"
import { pos } from "../lib/api"

/** Who is logged in and whose shift is open. The main process decides; this is read again after every change. */
export function useSession() {
  const [session, setSession] = useState<Session | null>(null)
  const refresh = useCallback(async () => setSession(await pos.session()), [])
  useEffect(() => void refresh(), [refresh])
  const logOut = useCallback(async () => {
    await pos.logOut()
    await refresh()
  }, [refresh])
  return { session, refresh, logOut }
}
