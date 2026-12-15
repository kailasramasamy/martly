import { crc32, deflateSync } from "node:zlib"
import type { MonoBitmap } from "../src/shared/escpos/encoder"

/** Minimal PNG encoder for 1-bit printer bitmaps (black = 1), using only node:zlib. */
export function monoBitmapToPng(image: MonoBitmap): Buffer {
  const bytesPerRow = image.width / 8
  const raw = Buffer.alloc((bytesPerRow + 1) * image.height)
  for (let y = 0; y < image.height; y++) {
    raw[y * (bytesPerRow + 1)] = 0 // filter: none
    for (let x = 0; x < bytesPerRow; x++) {
      // PNG grayscale 1-bit uses 1 = white, printers use 1 = black
      raw[y * (bytesPerRow + 1) + 1 + x] = ~image.data[y * bytesPerRow + x] & 0xff
    }
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(image.width, 0)
  header.writeUInt32BE(image.height, 4)
  header.set([1, 0, 0, 0, 0], 8) // bit depth 1, grayscale, deflate, no filter, no interlace
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ])
}

function chunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, "ascii"), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([length, body, crc])
}
