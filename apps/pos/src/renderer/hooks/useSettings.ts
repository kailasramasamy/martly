import { useCallback, useEffect, useState } from "react"
import type { PosSettings } from "../../shared/types"
import { pos } from "../lib/api"

export function useSettings() {
  const [settings, setSettings] = useState<PosSettings | null>(null)

  useEffect(() => {
    void pos.getSettings().then(setSettings)
  }, [])

  const save = useCallback(async (next: PosSettings) => {
    await pos.saveSettings(next)
    setSettings(next)
  }, [])

  return { settings, save }
}
