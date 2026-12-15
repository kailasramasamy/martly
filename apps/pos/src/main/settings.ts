import { DEFAULT_SETTINGS } from "../shared/defaults"
import { settingsProblem } from "../shared/settings"
import type { PosSettings } from "../shared/types"
import type { Db } from "./db"

const KEY = "pos"

export function getSettings(db: Db): PosSettings {
  const row = db.prepare("SELECT value FROM settings WHERE key = ?").get(KEY) as { value: string } | undefined
  const stored = row ? (JSON.parse(row.value) as Partial<PosSettings>) : {}
  const store = { ...DEFAULT_SETTINGS.store, ...stored.store }
  return {
    printer: { ...DEFAULT_SETTINGS.printer, ...stored.printer },
    store: { ...store, counterCode: store.counterCode || lastBilledCode(db) },
  }
}

/** A counter that billed before its code was ever saved keeps the code on its bills, so its numbers carry on. */
function lastBilledCode(db: Db): string {
  const row = db.prepare("SELECT invoice_no FROM sales ORDER BY created_at DESC LIMIT 1").get() as { invoice_no: string } | undefined
  return row?.invoice_no.split("/")[0] ?? ""
}

export function saveSettings(db: Db, settings: PosSettings): void {
  const problem = settingsProblem(settings)
  if (problem) throw new RangeError(problem)
  db.prepare(
    "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
  ).run(KEY, JSON.stringify(settings))
}
