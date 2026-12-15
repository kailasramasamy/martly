import { DEFAULT_SETTINGS } from "../shared/defaults"
import type { PosSettings } from "../shared/types"
import type { Db } from "./db"

const KEY = "pos"

export function getSettings(db: Db): PosSettings {
  const row = db.prepare("SELECT value FROM settings WHERE key = ?").get(KEY) as { value: string } | undefined
  if (!row) return DEFAULT_SETTINGS
  const stored = JSON.parse(row.value) as Partial<PosSettings>
  return {
    printer: { ...DEFAULT_SETTINGS.printer, ...stored.printer },
    store: { ...DEFAULT_SETTINGS.store, ...stored.store },
  }
}

export function saveSettings(db: Db, settings: PosSettings): void {
  db.prepare(
    "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
  ).run(KEY, JSON.stringify(settings))
}
