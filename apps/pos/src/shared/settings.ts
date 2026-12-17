import { gstinProblem } from "./gstin"
import type { PosSettings } from "./types"

/** Up to 4 characters, so "C1/2627/000123" stays inside the 16-character GST invoice limit. */
export function isCounterCode(code: string): boolean {
  return /^[A-Z0-9]{1,4}$/.test(code)
}

const isPhone = (s: string) => /^\+?[0-9][0-9 -]{5,18}$/.test(s)
const isEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)
const isWebsite = (s: string) => /^(https?:\/\/)?[^\s/.]+\.[^\s]+$/i.test(s)

/** What is wrong with the shop's details: each one may be left empty */
function storeProblem({ phone, email, website, fssai, gstin }: PosSettings["store"]): string | null {
  if (phone && !isPhone(phone)) return "The phone number has only digits, spaces, - and + (e.g. 04342 123456)"
  if (email && !isEmail(email)) return "The email doesn't look right (e.g. psbstores@gmail.com)"
  if (website && !isWebsite(website)) return "The website doesn't look right (e.g. psbstores.in)"
  if (fssai && !/^\d{14}$/.test(fssai)) return "The FSSAI licence number has 14 digits"
  if (gstin && gstinProblem(gstin)) return `The shop's GSTIN: ${gstinProblem(gstin)}`
  return null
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
  if (!between(store.discountLimitPct, 0, 100)) return "The discount limit must be 0 to 100%"
  if (!between(store.pointsPerHundred, 0, 100) || !Number.isInteger(store.pointsPerHundred)) return "Points per ₹100 must be a whole number, 0 to 100"
  if (!between(store.pointsMinSpend, 0, 100_000) || !Number.isInteger(store.pointsMinSpend)) return "The least points to spend must be a whole number"
  if (!between(store.pointsMaxPct, 0, 90)) return "Points can pay 0 to 90% of a bill"
  return storeProblem(store)
}
