import type { MonoBitmap } from "../../shared/escpos/encoder"
import type { Rasterize } from "../../shared/receipt"

const FONT_FAMILY = '"Noto Sans Tamil", "Tamil Sangam MN", "Latha", sans-serif'

/** Renders a line of text (e.g. Tamil) into a 1-bit bitmap for ESC/POS raster printing. */
export const rasterizeText: Rasterize = (text, { widthDots, fontPx, align = "center" }) => {
  const canvas = document.createElement("canvas")
  const ctx = canvas.getContext("2d", { willReadFrequently: true })
  if (!ctx) return null
  let size = fontPx
  ctx.font = `${size}px ${FONT_FAMILY}`
  while (ctx.measureText(text).width > widthDots && size > 10) {
    size -= 1
    ctx.font = `${size}px ${FONT_FAMILY}`
  }
  const height = Math.ceil(size * 1.6)
  canvas.width = widthDots
  canvas.height = height
  ctx.fillStyle = "#fff"
  ctx.fillRect(0, 0, widthDots, height)
  ctx.fillStyle = "#000"
  ctx.font = `${size}px ${FONT_FAMILY}`
  ctx.textAlign = align
  ctx.textBaseline = "middle"
  ctx.fillText(text, align === "center" ? widthDots / 2 : 0, height / 2)
  return toMonoBitmap(ctx.getImageData(0, 0, widthDots, height))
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
