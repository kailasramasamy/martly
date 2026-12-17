import { EscPosBuilder } from "./escpos/encoder"
import { shopHeader, wrapWords, type Rasterize } from "./receipt"
import type { PrinterConfig, StoreInfo } from "./types"

/** 1234 5678 9012: easier to read out and type */
export const codeText = (code: string) => code.replace(/(\d{4})(?=\d)/g, "$1 ")

/** The paper for the shop's safe: how a manager who forgot their PIN gets back in */
export function buildRecoverySlip(code: string, store: StoreInfo, printer: PrinterConfig, rasterize: Rasterize | null, now = new Date()): Uint8Array {
  const esc = new EscPosBuilder()
  const width = printer.charsPerLine
  const layout = { esc, width, printer, rasterize }
  shopHeader(layout, store, "MANAGER RECOVERY CODE", [])
  esc.line(`Counter ${store.counterCode}, ${now.toLocaleDateString("en-IN", { dateStyle: "medium" })}`).feed(1)
  esc.align("center").bold(true).large(true).line(codeText(code)).large(false).bold(false).align("left").feed(1)
  const say = (text: string) => wrapWords(text, width).forEach((line) => esc.line(line))
  say("If a manager forgets their PIN: on the login screen press F2, type this code and choose a new PIN.")
  say("It works once. A new code prints then, and this one stops working.")
  esc.feed(1)
  say("Keep this paper in a safe place, away from the counter.")
  return esc.feed(3).cut().build()
}
