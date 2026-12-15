/** Minimal ESC/POS command builder for 80 mm receipt printers such as the TVS RP 3220 STAR. */
export const ESC = 0x1b
export const GS = 0x1d
export const LF = 0x0a

export type Align = "left" | "center" | "right"
export const ALIGN_CODES: Record<Align, number> = { left: 0, center: 1, right: 2 }

/** 1-bit image, rows packed MSB-first, ceil(width / 8) bytes per row; 1 = black dot. */
export interface MonoBitmap {
  width: number
  height: number
  data: Uint8Array
}

export class EscPosBuilder {
  private chunks: number[] = []

  init(): this {
    return this.raw(ESC, 0x40)
  }

  align(align: Align): this {
    return this.raw(ESC, 0x61, ALIGN_CODES[align])
  }

  bold(on: boolean): this {
    return this.raw(ESC, 0x45, on ? 1 : 0)
  }

  /** Double width and height when on. */
  large(on: boolean): this {
    return this.raw(GS, 0x21, on ? 0x11 : 0x00)
  }

  /** Prints one line. Non-ASCII characters (Tamil, ₹) cannot be sent as text: use raster(). */
  line(text = ""): this {
    const ascii = [...text].map((ch) => {
      const code = ch.charCodeAt(0)
      return code >= 0x20 && code < 0x7f ? code : 0x3f
    })
    return this.raw(...ascii, LF)
  }

  feed(lines: number): this {
    return this.raw(ESC, 0x64, lines)
  }

  /** GS v 0: print a raster bit image. */
  raster(image: MonoBitmap): this {
    const bytesPerRow = Math.ceil(image.width / 8)
    if (image.data.length !== bytesPerRow * image.height) {
      throw new RangeError("Bitmap data length does not match its width and height")
    }
    this.raw(GS, 0x76, 0x30, 0x00, bytesPerRow & 0xff, bytesPerRow >> 8)
    this.raw(image.height & 0xff, image.height >> 8)
    for (const byte of image.data) this.chunks.push(byte)
    return this
  }

  /** Feed to the cutter and make a partial cut. */
  cut(): this {
    return this.raw(GS, 0x56, 0x42, 0x00)
  }

  /** Pulse the cash drawer connected to the printer's drawer port (pin 2). */
  openDrawer(): this {
    return this.raw(ESC, 0x70, 0x00, 0x19, 0xfa)
  }

  build(): Uint8Array {
    return Uint8Array.from(this.chunks)
  }

  private raw(...bytes: number[]): this {
    for (const b of bytes) this.chunks.push(b)
    return this
  }
}
