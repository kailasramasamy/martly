import { useState } from "react"
import { thumbnailSrc } from "../../shared/thumbnails"

/** Product thumbnail from the counter's own disk; a neutral tile when there's no photo (yet). */
export function Thumb({ productId, size }: { productId: string; size: number }) {
  const [missing, setMissing] = useState(false)
  const box = { width: size, height: size }
  if (missing) return <div style={box} className="shrink-0 rounded-lg bg-slate-100" aria-hidden />
  return (
    <img
      src={thumbnailSrc(productId)}
      style={box}
      alt=""
      decoding="async"
      onError={() => setMissing(true)}
      className="shrink-0 rounded-lg bg-white object-contain"
    />
  )
}
