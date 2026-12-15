/**
 * Simulated ESC/POS network printer (stands in for a TVS RP 3220 AUE on port 9100).
 * Point the POS at it: Settings → Network printer → 127.0.0.1 : 9100.
 *
 *   pnpm --filter @martly/pos printer-sim [--port 9100] [--out ./sim-prints] [--cols 42]
 *
 * Each job is decoded, shown in the terminal, and saved as .bin (raw bytes) and .html (paper view).
 * Stop the simulator to test how the POS handles an offline printer.
 */
import { mkdirSync, writeFileSync } from "node:fs"
import { createServer, type Socket } from "node:net"
import { join, resolve } from "node:path"
import { parseArgs } from "node:util"
import { decodeEscPos, UnsupportedCommandError, type PreviewOp } from "../src/shared/escpos/decoder"
import { receiptToHtml } from "./receipt-html"

const { values } = parseArgs({
  options: {
    port: { type: "string", default: "9100" },
    out: { type: "string", default: "sim-prints" },
    cols: { type: "string", default: "42" },
  },
})
const port = Number(values.port)
const outDir = resolve(values.out)
const cols = Number(values.cols)
let jobNo = 0

function showInTerminal(ops: PreviewOp[]): void {
  const border = `+${"-".repeat(cols + 2)}+`
  console.log(border)
  for (const op of ops) {
    if (op.type === "text") {
      const text = op.large ? op.text.split("").join(" ") : op.text
      const padded = op.align === "center" ? text.padStart(Math.floor((cols + text.length) / 2)) : text
      console.log(`| ${padded.slice(0, cols).padEnd(cols)} |`)
    } else if (op.type === "image") {
      console.log(`| ${`[image ${op.image.width}x${op.image.height} dots — see HTML]`.padEnd(cols)} |`)
    } else if (op.type !== "feed") {
      console.log(`| ${(op.type === "cut" ? "✂ paper cut" : "$ cash drawer opened").padEnd(cols)} |`)
    }
  }
  console.log(border)
}

function handleJob(bytes: Buffer, from: string): void {
  jobNo += 1
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15)
  const base = join(outDir, `job-${stamp}-${String(jobNo).padStart(3, "0")}`)
  writeFileSync(`${base}.bin`, bytes)
  console.log(`\nJob ${jobNo}: ${bytes.length} bytes from ${from}`)
  try {
    const ops = decodeEscPos(bytes)
    showInTerminal(ops)
    writeFileSync(`${base}.html`, receiptToHtml(ops, `Print job ${jobNo}`, cols))
    console.log(`Saved ${base}.html`)
  } catch (err) {
    if (!(err instanceof UnsupportedCommandError)) throw err
    console.error(`Job ${jobNo} has bytes a real printer may misprint: ${err.message}`)
  }
}

function onConnection(socket: Socket): void {
  const chunks: Buffer[] = []
  const from = `${socket.remoteAddress}:${socket.remotePort}`
  socket.on("data", (chunk) => chunks.push(chunk))
  socket.on("end", () => handleJob(Buffer.concat(chunks), from))
  socket.on("error", (err) => console.error(`Connection from ${from} failed: ${err.message}`))
}

mkdirSync(outDir, { recursive: true })
createServer(onConnection).listen(port, () => {
  console.log(`Printer simulator listening on 127.0.0.1:${port}, ${cols} columns, saving to ${outDir}`)
})
