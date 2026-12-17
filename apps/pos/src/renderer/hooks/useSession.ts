import { useCallback, useEffect, useState } from "react"
import type { Session } from "../../shared/cash"
import { pos } from "../lib/api"

/** A counter left logged in overnight logs out at the start of the next day: asked again this often */
const CHECK_EVERY_MS = 60_000

/** Who is logged in and whose shift is open. The main process decides; this is read again after every change. */
export function useSession() {
  const [session, setSession] = useState<Session | null>(null)
  const refresh = useCallback(async () => setSession(await pos.session()), [])
  useEffect(() => {
    void refresh()
    // only a change of who is logged in is taken: a new object every minute would redo whatever depends on it
    const timer = setInterval(() => void pos.session().then((next) => setSession((now) => (now?.staff?.id === next.staff?.id ? now : next))), CHECK_EVERY_MS)
    return () => clearInterval(timer)
  }, [refresh])
  const logOut = useCallback(async () => {
    await pos.logOut()
    await refresh()
  }, [refresh])
  return { session, refresh, logOut }
}
