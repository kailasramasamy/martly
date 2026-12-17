import { test } from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync, readdirSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { KEPT_LOG_DAYS, logError, readLog, startLog, wholeLog, writeLog } from "./log"
import { StaffError } from "./staff"

test("the log keeps a file a day for two weeks, marks refusals apart from errors, and reads back newest last", () => {
  const dir = mkdtempSync(join(tmpdir(), "pos-log-"))
  startLog(dir)
  for (let d = 1; d <= KEPT_LOG_DAYS + 3; d++) writeFileSync(join(dir, "logs", `pos-2026-11-${String(d).padStart(2, "0")}.log`), `2026-11-${d} INFO app: old\n`)
  writeFileSync(join(dir, "logs", "notes.txt"), "not ours")
  startLog(dir)
  assert.equal(readdirSync(join(dir, "logs")).filter((n) => n.startsWith("pos-")).length, KEPT_LOG_DAYS)
  assert.ok(readdirSync(join(dir, "logs")).includes("notes.txt"))
  writeLog("info", "app", "POS started", new Date("2026-12-17T10:00:00Z"))
  logError("pos:log-in", new StaffError("Wrong PIN"))
  logError("pos:save-sale", new TypeError("x is undefined"))
  const lines = readLog(3)
  assert.match(lines[0], /INFO app: POS started$/)
  assert.match(lines[1], /REFUSED pos:log-in: Wrong PIN$/)
  assert.match(lines[2], /ERROR pos:save-sale: TypeError: x is undefined/)
  assert.ok(wholeLog().startsWith("2026-11-4 INFO"))
})
