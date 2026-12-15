import { test } from "node:test"
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { mkdtempSync } from "node:fs"
import { readFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { DEFAULT_SETTINGS } from "../shared/defaults"
import { sendDevice, sendToPrinter } from "./printer"

const fifoTest = process.platform === "win32" ? test.skip : test

fifoTest("a blocked USB printer is pending, not failed; it refuses more jobs, and works again once it drains", async () => {
  // a pipe nobody reads blocks the write exactly like a printer without paper
  const path = join(mkdtempSync(join(tmpdir(), "pos-printer-")), "lp0")
  execFileSync("mkfifo", [path])
  let printed = 0
  const onPrinted = () => printed++
  assert.equal(await sendDevice(path, new Uint8Array([65]), onPrinted, 50), "pending")
  await assert.rejects(sendDevice(path, new Uint8Array([66]), onPrinted, 50), /still holding/)
  assert.equal(printed, 0, "not printed while it's blocked")
  assert.equal(await readFile(path, "utf8"), "A", "the blocked receipt prints by itself")
  await new Promise((resolve) => setTimeout(resolve, 20))
  assert.equal(printed, 1, "printed once the paper is in")
  const [result, text] = await Promise.all([sendDevice(path, new Uint8Array([67]), onPrinted, 1000), readFile(path, "utf8")])
  assert.equal(result, "sent")
  assert.equal(text, "C")
})

test("a print queue that fails is an ordinary error, and the bill isn't counted as printed", async () => {
  let printed = false
  const config = { ...DEFAULT_SETTINGS.printer, transport: "cups" as const, cupsQueue: "no-such-queue-for-test" }
  // larger than a pipe holds, so lp exits while it's still being written
  await assert.rejects(sendToPrinter(config, new Uint8Array(500_000), () => (printed = true)))
  assert.equal(printed, false)
})
