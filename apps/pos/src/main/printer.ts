import { spawn } from "node:child_process"
import { writeFile } from "node:fs/promises"
import { connect } from "node:net"
import type { PrinterConfig, PrintResult } from "../shared/types"

const TCP_TIMEOUT_MS = 5000
const DEVICE_TIMEOUT_MS = 15_000
const CUPS_TIMEOUT_MS = 15_000

/**
 * Sends raw ESC/POS bytes to the printer. "preview" prints nothing: the screen shows it.
 * tcp    → Ethernet printer (RP 3220 AUE) on port 9100, same on every OS
 * device → Linux USB printer at /dev/usb/lp0 (user must be in the "lp" group)
 * cups   → a raw CUPS queue (macOS USB testing, or Linux), via `lp -o raw`
 *
 * onPrinted runs once a real printer has taken all of it, which for a "pending" receipt is later on.
 */
export async function sendToPrinter(config: PrinterConfig, bytes: Uint8Array, onPrinted: () => void = () => {}): Promise<PrintResult> {
  switch (config.transport) {
    case "preview":
      return "sent"
    case "tcp":
      await sendTcp(config.host, config.port, bytes)
      onPrinted()
      return "sent"
    case "device":
      return sendDevice(config.devicePath, bytes, onPrinted)
    case "cups":
      await sendCups(config.cupsQueue, bytes)
      onPrinted()
      return "sent"
  }
}

let deviceWrite: Promise<void> | null = null

/**
 * A USB printer with no paper blocks the write for as long as it stays that way, and the write can't be
 * cancelled: it prints once paper is in. So after a while the POS stops waiting and reports it as pending
 * (not failed, or the receipt would be printed twice), and refuses more until that write is through.
 */
export async function sendDevice(path: string, bytes: Uint8Array, onPrinted: () => void, timeoutMs = DEVICE_TIMEOUT_MS): Promise<PrintResult> {
  if (deviceWrite) throw new Error("USB printer is still holding the previous receipt: check paper and cable")
  deviceWrite = writeFile(path, bytes).finally(() => (deviceWrite = null)).then(onPrinted)
  let timer: NodeJS.Timeout | undefined
  const timeout = new Promise<PrintResult>((resolve) => {
    timer = setTimeout(() => resolve("pending"), timeoutMs)
  })
  return Promise.race([deviceWrite.then((): PrintResult => "sent"), timeout]).finally(() => clearTimeout(timer))
}

function sendTcp(host: string, port: number, bytes: Uint8Array): Promise<void> {
  return new Promise((resolve, reject) => {
    const socket = connect({ host, port })
    socket.setTimeout(TCP_TIMEOUT_MS, () => {
      socket.destroy()
      reject(new Error(`Printer at ${host}:${port} did not respond`))
    })
    socket.once("error", (err: NodeJS.ErrnoException) => reject(new Error(describeTcpError(err, host, port))))
    socket.once("connect", () => socket.end(bytes, () => resolve()))
  })
}

const TCP_ERRORS: Record<string, string> = {
  ECONNREFUSED: "is switched off or not accepting prints",
  EHOSTUNREACH: "cannot be reached on the network",
  ENETUNREACH: "cannot be reached on the network",
  ETIMEDOUT: "did not respond",
}

function describeTcpError(err: NodeJS.ErrnoException, host: string, port: number): string {
  const reason = (err.code && TCP_ERRORS[err.code]) ?? err.message
  return `Printer at ${host}:${port} ${reason}`
}

function sendCups(queue: string, bytes: Uint8Array): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn("lp", ["-d", queue, "-o", "raw"], { timeout: CUPS_TIMEOUT_MS })
    let stderr = ""
    child.stderr.on("data", (chunk: Buffer) => (stderr += chunk.toString()))
    child.once("error", reject)
    child.once("close", (code) =>
      code === 0 ? resolve() : reject(new Error(code === null ? "Print queue did not respond" : `lp exited with ${code}: ${stderr.trim()}`)),
    )
    // lp stopping early breaks this pipe; "close" above reports why
    child.stdin.on("error", () => undefined)
    child.stdin.end(bytes)
  })
}
