import type { MonoBitmap } from "../../shared/escpos/encoder"
import type { Rasterize } from "../../shared/receipt"

const FONT_FAMILY = '"Noto Sans Tamil", "Tamil Sangam MN", "Latha", sans-serif'

const fontAt = (size: number) => `${size}px ${FONT_FAMILY}`

/** Largest size up to fontPx at which the text fits on one line (for headings). */
function shrinkToFit(ctx: CanvasRenderingContext2D, text: string, fontPx: number, widthDots: number): number {
  let size = fontPx
  ctx.font = fontAt(size)
  while (ctx.measureText(text).width > widthDots && size > 10) {
    size -= 1
    ctx.font = fontAt(size)
  }
  return size
}

/** Breaks text into lines that fit maxWidth at the current font, at spaces. */
function wrapToWidth(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = []
  let current = ""
  for (const word of text.trim().split(/\s+/)) {
    const candidate = current ? `${current} ${word}` : word
    if (current && ctx.measureText(candidate).width > maxWidth) {
      lines.push(current)
      current = word
    } else current = candidate
  }
  if (current) lines.push(current)
  return lines
}

/**
 * Renders text the printer has no font for (Tamil) into a 1-bit bitmap for ESC/POS raster printing.
 * Headings shrink to fit one line; item names (wrapIndentDots set) wrap at full size, indented.
 */
export const rasterizeText: Rasterize = (text, { widthDots, fontPx, align = "center", wrapIndentDots }) => {
  const canvas = document.createElement("canvas")
  const ctx = canvas.getContext("2d", { willReadFrequently: true })
  if (!ctx) return null
  const wrap = wrapIndentDots !== undefined
  const indent = wrapIndentDots ?? 0
  const size = wrap ? fontPx : shrinkToFit(ctx, text, fontPx, widthDots)
  ctx.font = fontAt(size)
  const lines = wrap ? wrapToWidth(ctx, text, widthDots - indent) : [text]
  const lineHeight = Math.ceil(size * 1.5)
  canvas.width = widthDots
  canvas.height = lineHeight * lines.length + Math.ceil(size * 0.2)
  ctx.fillStyle = "#fff"
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = "#000"
  ctx.font = fontAt(size)
  ctx.textAlign = align
  ctx.textBaseline = "middle"
  const x = align === "center" ? widthDots / 2 : indent
  lines.forEach((line, i) => ctx.fillText(line, x, lineHeight * i + lineHeight / 2 + Math.ceil(size * 0.1)))
  return toMonoBitmap(ctx.getImageData(0, 0, canvas.width, canvas.height))
}

function toMonoBitmap(img: ImageData): MonoBitmap {
  const bytesPerRow = Math.ceil(img.width / 8)
  const data = new Uint8Array(bytesPerRow * img.height)
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      const i = (y * img.width + x) * 4
      const luminance = 0.299 * img.data[i] + 0.587 * img.data[i + 1] + 0.114 * img.data[i + 2]
      if (luminance < 128) data[y * bytesPerRow + (x >> 3)] |= 0x80 >> (x & 7)
    }
  }
  return { width: bytesPerRow * 8, height: img.height, data }
}
