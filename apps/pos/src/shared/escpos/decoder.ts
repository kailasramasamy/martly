import { ALIGN_CODES, ESC, GS, LF, type Align, type MonoBitmap } from "./encoder"

/**
 * Decodes the ESC/POS subset EscPosBuilder emits into drawable operations, so the
 * preview printer shows exactly the bytes a real printer would receive.
 */
export type PreviewOp =
  | { type: "text"; text: string; align: Align; bold: boolean; large: boolean }
  | { type: "image"; image: MonoBitmap; align: Align }
  | { type: "feed"; lines: number }
  | { type: "cut" }
  | { type: "drawer" }

export class UnsupportedCommandError extends Error {
  constructor(offset: number, bytes: Uint8Array) {
    const hex = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join(" ")
    super(`Unsupported ESC/POS command at byte ${offset}: ${hex}`)
    this.name = "UnsupportedCommandError"
  }
}

interface State {
  align: Align
  bold: boolean
  large: boolean
  text: string
}

const alignFromCode = (code: number): Align =>
  (Object.keys(ALIGN_CODES) as Align[]).find((a) => ALIGN_CODES[a] === code) ?? "left"

export function decodeEscPos(bytes: Uint8Array): PreviewOp[] {
  const ops: PreviewOp[] = []
  const state: State = { align: "left", bold: false, large: false, text: "" }
  let i = 0
  while (i < bytes.length) {
    const b = bytes[i]
    if (b === LF) {
      ops.push({ type: "text", text: state.text, align: state.align, bold: state.bold, large: state.large })
      state.text = ""
      i += 1
    } else if (b === ESC) {
      i = decodeEsc(bytes, i, state, ops)
    } else if (b === GS) {
      i = decodeGs(bytes, i, state, ops)
    } else {
      state.text += String.fromCharCode(b)
      i += 1
    }
  }
  return ops
}

function decodeEsc(bytes: Uint8Array, i: number, state: State, ops: PreviewOp[]): number {
  const cmd = bytes[i + 1]
  switch (cmd) {
    case 0x40:
      Object.assign(state, { align: "left", bold: false, large: false, text: "" })
      return i + 2
    case 0x61:
      state.align = alignFromCode(bytes[i + 2])
      return i + 3
    case 0x45:
      state.bold = bytes[i + 2] === 1
      return i + 3
    case 0x64:
      ops.push({ type: "feed", lines: bytes[i + 2] })
      return i + 3
    case 0x70:
      ops.push({ type: "drawer" })
      return i + 5
    default:
      throw new UnsupportedCommandError(i, bytes.slice(i, i + 3))
  }
}

function decodeGs(bytes: Uint8Array, i: number, state: State, ops: PreviewOp[]): number {
  const cmd = bytes[i + 1]
  if (cmd === 0x21) {
    state.large = bytes[i + 2] !== 0
    return i + 3
  }
  if (cmd === 0x56) {
    ops.push({ type: "cut" })
    return i + 4
  }
  if (cmd === 0x76 && bytes[i + 2] === 0x30) {
    const bytesPerRow = bytes[i + 4] | (bytes[i + 5] << 8)
    const height = bytes[i + 6] | (bytes[i + 7] << 8)
    const start = i + 8
    const data = bytes.slice(start, start + bytesPerRow * height)
    ops.push({ type: "image", image: { width: bytesPerRow * 8, height, data }, align: state.align })
    return start + data.length
  }
  throw new UnsupportedCommandError(i, bytes.slice(i, i + 3))
}
