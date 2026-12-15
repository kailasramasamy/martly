import { test } from "node:test"
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { mkdtempSync } from "node:fs"
import { readFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { sendDevice } from "./printer"

const fifoTest = process.platform === "win32" ? test.skip : test

fifoTest("a blocked USB printer is pending, not failed; it refuses more jobs, and works again once it drains", async () => {
  // a pipe nobody reads blocks the write exactly like a printer without paper
  const path = join(mkdtempSync(join(tmpdir(), "pos-printer-")), "lp0")
  execFileSync("mkfifo", [path])
  assert.equal(await sendDevice(path, new Uint8Array([65]), 50), "pending")
  await assert.rejects(sendDevice(path, new Uint8Array([66]), 50), /still holding/)
  assert.equal(await readFile(path, "utf8"), "A", "the blocked receipt prints by itself")
  await new Promise((resolve) => setTimeout(resolve, 20))
  const [result, text] = await Promise.all([sendDevice(path, new Uint8Array([67]), 1000), readFile(path, "utf8")])
  assert.equal(result, "sent")
  assert.equal(text, "C")
})
