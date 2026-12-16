import type { PosSettings } from "./types"

/** Up to 4 characters, so "C1/2627/000123" stays inside the 16-character GST invoice limit. */
export function isCounterCode(code: string): boolean {
  return /^[A-Z0-9]{1,4}$/.test(code)
}

const between = (n: number, min: number, max: number) => Number.isInteger(n) && n >= min && n <= max

/** Why these settings can't be used, or null when they can. Checked in the dialog and again when saved. */
export function settingsProblem({ printer, store }: PosSettings): string | null {
  if (!isCounterCode(store.counterCode)) return "Give this counter its own code, 1–4 letters or digits (e.g. C2)"
  if (!between(printer.charsPerLine, 32, 64)) return "Characters per line must be 32 to 64"
  if (!between(printer.paperDots, 200, 1000)) return "Paper width must be 200 to 1000 dots"
  if (printer.transport === "tcp" && !printer.host.trim()) return "Enter the printer's IP address"
  if (printer.transport === "tcp" && !between(printer.port, 1, 65535)) return "Printer port must be 1 to 65535"
  if (!between(store.returnDays, 0, 365)) return "Days for returns must be 0 to 365"
  if (!between(store.cashLimit, 0, 10_000)) return "The cash difference limit must be 0 to 10000 rupees"
  return null
}
