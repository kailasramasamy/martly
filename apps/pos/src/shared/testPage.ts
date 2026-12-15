import { EscPosBuilder } from "./escpos/encoder"
import type { Rasterize } from "./receipt"
import type { PrinterConfig } from "./types"

/** Digits 1234567890… of the given length, for counting columns on paper. */
export function ruler(length: number): string {
  return Array.from({ length }, (_, i) => String((i + 1) % 10)).join("")
}

/**
 * Calibration page for a new printer: the 48-column ruler shows where the printer
 * wraps (set charsPerLine to that), and the Tamil line checks raster width and darkness.
 */
export function buildTestPage(printer: PrinterConfig, rasterize: Rasterize | null): Uint8Array {
  const esc = new EscPosBuilder().init().align("center").bold(true).line("MARTLY POS TEST PRINT").bold(false)
  esc.align("left").line(`Configured columns: ${printer.charsPerLine}`).line(ruler(printer.charsPerLine))
  esc.line("48 columns (wraps if the printer has fewer):").line(ruler(48))
  esc.large(true).line("LARGE TEXT").large(false).bold(true).line("Bold text").bold(false)
  const tamil = rasterize?.("தமிழ் அச்சு சோதனை — துவரம் பருப்பு", { widthDots: printer.paperDots, fontPx: 26 })
  if (tamil) esc.raster(tamil)
  const bytesPerRow = Math.ceil(printer.paperDots / 8)
  const fullWidth = { width: bytesPerRow * 8, height: 8, data: new Uint8Array(bytesPerRow * 8).fill(0xff) }
  esc.line(`Full-width bar (${printer.paperDots} dots):`).raster(fullWidth)
  return esc.feed(3).cut().build()
}
