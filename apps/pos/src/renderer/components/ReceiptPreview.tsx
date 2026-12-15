import { useEffect, useRef } from "react"
import { decodeEscPos, type PreviewOp } from "../../shared/escpos/decoder"
import type { MonoBitmap } from "../../shared/escpos/encoder"
import type { PrinterConfig } from "../../shared/types"

interface Props {
  bytes: Uint8Array
  printer: PrinterConfig
}

const PAPER_CSS_PX = 360

/** Preview printer: draws exactly the ESC/POS bytes sent to (or meant for) the thermal printer. */
export function ReceiptPreview({ bytes, printer }: Props) {
  const ops = decodeEscPos(bytes)
  const charPx = PAPER_CSS_PX / printer.charsPerLine
  const scale = PAPER_CSS_PX / printer.paperDots
  return (
    <div className="mx-auto w-fit bg-white px-3 py-4 shadow-md" style={{ width: PAPER_CSS_PX + 24 }}>
      {ops.map((op, i) => (
        <PreviewLine key={i} op={op} charPx={charPx} scale={scale} />
      ))}
    </div>
  )
}

function PreviewLine({ op, charPx, scale }: { op: PreviewOp; charPx: number; scale: number }) {
  const justify = (align: string) => ({ left: "start", center: "center", right: "end" })[align]
  switch (op.type) {
    case "text": {
      const size = op.large ? charPx * 2 : charPx
      return (
        <div
          className="whitespace-pre font-mono leading-tight"
          style={{ fontSize: size / 0.6, fontWeight: op.bold ? 700 : 400, textAlign: op.align, height: size / 0.6 * 1.2 }}
        >
          {op.text}
        </div>
      )
    }
    case "image":
      return <div style={{ display: "flex", justifyContent: justify(op.align) }}><Bitmap image={op.image} scale={scale} /></div>
    case "feed":
      return <div style={{ height: op.lines * charPx * 2 }} />
    case "cut":
      return <div className="my-2 border-t-2 border-dashed border-slate-300 text-center text-xs text-slate-400">✂ cut</div>
    case "drawer":
      return <div className="text-center text-xs font-medium text-emerald-600">cash drawer opened</div>
  }
}

function Bitmap({ image, scale }: { image: MonoBitmap; scale: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const ctx = ref.current?.getContext("2d")
    if (!ctx) return
    const pixels = ctx.createImageData(image.width, image.height)
    const bytesPerRow = image.width / 8
    for (let y = 0; y < image.height; y++) {
      for (let x = 0; x < image.width; x++) {
        const black = image.data[y * bytesPerRow + (x >> 3)] & (0x80 >> (x & 7))
        pixels.data.set(black ? [0, 0, 0, 255] : [255, 255, 255, 255], (y * image.width + x) * 4)
      }
    }
    ctx.putImageData(pixels, 0, 0)
  }, [image])
  return <canvas ref={ref} width={image.width} height={image.height} style={{ width: image.width * scale, height: image.height * scale }} />
}
