import { spawn } from "node:child_process"
import { writeFile } from "node:fs/promises"
import { connect } from "node:net"
import type { PrinterConfig } from "../shared/types"

const TCP_TIMEOUT_MS = 5000

/**
 * Sends raw ESC/POS bytes to the printer. "preview" prints nothing: the screen shows it.
 * tcp    → Ethernet printer (RP 3220 AUE) on port 9100, same on every OS
 * device → Linux USB printer at /dev/usb/lp0 (user must be in the "lp" group)
 * cups   → a raw CUPS queue (macOS USB testing, or Linux), via `lp -o raw`
 */
export async function sendToPrinter(config: PrinterConfig, bytes: Uint8Array): Promise<void> {
  switch (config.transport) {
    case "preview":
      return
    case "tcp":
      return sendTcp(config.host, config.port, bytes)
    case "device":
      return writeFile(config.devicePath, bytes)
    case "cups":
      return sendCups(config.cupsQueue, bytes)
  }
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
    const child = spawn("lp", ["-d", queue, "-o", "raw"])
    let stderr = ""
    child.stderr.on("data", (chunk: Buffer) => (stderr += chunk.toString()))
    child.once("error", reject)
    child.once("close", (code) =>
      code === 0 ? resolve() : reject(new Error(`lp exited with ${code}: ${stderr.trim()}`)),
    )
    child.stdin.end(bytes)
  })
}
