import { appendFileSync, mkdirSync, readdirSync, readFileSync, unlinkSync } from "node:fs"
import { join } from "node:path"

/** Days of log files kept on the counter */
export const KEPT_LOG_DAYS = 14
const LONGEST_LINE = 500
const NAME = /^pos-(\d{4}-\d{2}-\d{2})\.log$/

let folder: string | null = null

const two = (n: number) => String(n).padStart(2, "0")
const dayOf = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`
/** The shop's own time, as people there will read it */
const timeOf = (d: Date) => `${dayOf(d)} ${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`

/** One file a day in dir/logs, for reading when a shop reports a problem; older ones go. Never PINs or payment references. */
export function startLog(dir: string): void {
  folder = join(dir, "logs")
  mkdirSync(folder, { recursive: true })
  const files = logFiles()
  files.slice(KEPT_LOG_DAYS).forEach((name) => unlinkSync(join(folder ?? "", name)))
}

/** Newest first */
export function logFiles(): string[] {
  return folder ? readdirSync(folder).filter((name) => NAME.test(name)).sort().reverse() : []
}

export type LogLevel = "info" | "refused" | "error"

/** Writes one line; a no-op until startLog, as in tests */
export function writeLog(level: LogLevel, where: string, message: string, now = new Date()): void {
  if (!folder) return
  const line = `${timeOf(now)} ${level.toUpperCase()} ${where}: ${message.replace(/\s+/g, " ").slice(0, LONGEST_LINE)}\n`
  appendFileSync(join(folder, `pos-${dayOf(now)}.log`), line)
}

/** An error a person caused or can fix (a wrong PIN, an empty field) is "refused"; anything else is an error in the POS */
export function logError(where: string, err: unknown): void {
  const expected = err instanceof Error && err.constructor !== Error && !(err instanceof TypeError) && !(err instanceof ReferenceError)
  const text = err instanceof Error ? (expected ? err.message : (err.stack ?? err.message)) : String(err)
  writeLog(expected ? "refused" : "error", where, text)
}

/** The newest lines, newest last, for the Problems log tab */
export function readLog(lines: number): string[] {
  const out: string[] = []
  for (const name of logFiles()) {
    const text = readFileSync(join(folder ?? "", name), "utf8").trimEnd()
    out.unshift(...(text ? text.split("\n") : []))
    if (out.length >= lines) break
  }
  return out.slice(-lines)
}

/** Every log file kept, oldest first, as one text */
export function wholeLog(): string {
  return [...logFiles()].reverse().map((name) => readFileSync(join(folder ?? "", name), "utf8")).join("")
}
