import { test } from "node:test"
import assert from "node:assert/strict"
import { EscPosBuilder } from "./encoder"
import { decodeEscPos, UnsupportedCommandError } from "./decoder"

test("text styling round-trips through the decoder", () => {
  const bytes = new EscPosBuilder().init().align("center").bold(true).large(true).line("PSB").build()
  assert.deepEqual(decodeEscPos(bytes), [
    { type: "text", text: "PSB", align: "center", bold: true, large: true },
  ])
})

test("non-ASCII text is replaced, never sent raw", () => {
  const bytes = new EscPosBuilder().line("₹10 அ").build()
  assert.ok([...bytes].every((b) => b < 0x80))
})

test("raster image, cut and drawer round-trip", () => {
  const image = { width: 16, height: 2, data: Uint8Array.from([0xff, 0x00, 0x0f, 0xf0]) }
  const ops = decodeEscPos(new EscPosBuilder().raster(image).cut().openDrawer().build())
  assert.equal(ops.length, 3)
  assert.deepEqual(ops[0], { type: "image", image, align: "left" })
  assert.deepEqual(ops.slice(1), [{ type: "cut" }, { type: "drawer" }])
})

test("raster rejects mismatched bitmap size", () => {
  assert.throws(() => new EscPosBuilder().raster({ width: 16, height: 2, data: new Uint8Array(3) }), RangeError)
})

test("unknown commands fail loudly", () => {
  assert.throws(() => decodeEscPos(Uint8Array.from([0x1b, 0x99])), UnsupportedCommandError)
})
