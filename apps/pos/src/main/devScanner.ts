import { setTimeout as sleep } from "node:timers/promises"
import { type WebContents } from "electron"
import { handle } from "./handle"
import { IPC } from "../shared/ipc"

/**
 * Development-only scanner simulator. Types the barcode into whatever has focus through
 * Chromium's real input pipeline, then Enter — exactly what the BS-i302g does in USB keyboard mode.
 * gapMs ≈ 5 behaves like the scanner; ≈ 120 behaves like a person typing.
 */
async function typeBarcode(target: WebContents, barcode: string, gapMs: number): Promise<void> {
  for (const ch of barcode) {
    target.sendInputEvent({ type: "keyDown", keyCode: ch })
    target.sendInputEvent({ type: "char", keyCode: ch })
    target.sendInputEvent({ type: "keyUp", keyCode: ch })
    await sleep(gapMs)
  }
  target.sendInputEvent({ type: "keyDown", keyCode: "Return" })
  target.sendInputEvent({ type: "char", keyCode: "\r" })
  target.sendInputEvent({ type: "keyUp", keyCode: "Return" })
}

export function registerDevScanner(): void {
  handle(IPC.devScan, (event, barcode: string, gapMs: number) => typeBarcode(event.sender, barcode, gapMs))
}
