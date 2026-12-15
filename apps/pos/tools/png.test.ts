import { test } from "node:test"
import assert from "node:assert/strict"
import { inflateSync } from "node:zlib"
import { monoBitmapToPng } from "./png"

test("encodes a 1-bit bitmap as a valid PNG with inverted pixels", () => {
  const png = monoBitmapToPng({ width: 8, height: 2, data: Uint8Array.from([0xf0, 0x0f]) })
  assert.deepEqual([...png.subarray(1, 4)], [0x50, 0x4e, 0x47]) // "PNG"
  assert.equal(png.readUInt32BE(16), 8) // IHDR width
  assert.equal(png.readUInt32BE(20), 2) // IHDR height
  const idatLength = png.readUInt32BE(33)
  const raw = inflateSync(png.subarray(41, 41 + idatLength))
  assert.deepEqual([...raw], [0, 0x0f, 0, 0xf0])
})
