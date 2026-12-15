import { useMemo } from "react"
import { encode } from "uqr"

/** A QR code drawn as SVG squares, with the standard 4-module quiet zone so phones read it at a glance. */
export function UpiQr({ link }: { link: string }) {
  const { size, data } = useMemo(() => encode(link, { ecc: "M", border: 4 }), [link])
  const path = data.flatMap((row, y) => row.flatMap((on, x) => (on ? [`M${x} ${y}h1v1h-1z`] : []))).join("")
  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="h-56 w-56 shrink-0" shapeRendering="crispEdges" role="img" aria-label="UPI payment QR code">
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  )
}
