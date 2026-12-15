import { useEffect, useState } from "react"
import type { Product } from "../../shared/types"
import { pos } from "../lib/api"

const SPEEDS = { scanner: 5, typing: 120 } as const
/** Like a real scanner, the buttons don't take focus from wherever the cashier is typing */
const keepFocus = (e: React.MouseEvent) => e.preventDefault()
type Speed = keyof typeof SPEEDS

/** Development-only panel that fires simulated scans at whatever currently has focus. */
export function ScannerSimulator() {
  const [open, setOpen] = useState(false)
  const [products, setProducts] = useState<Product[]>([])
  const [speed, setSpeed] = useState<Speed>("scanner")
  const [custom, setCustom] = useState("")

  useEffect(() => {
    if (open) void pos.listProducts().then(setProducts)
  }, [open])

  const scan = (barcode: string) => void pos.devScan(barcode, SPEEDS[speed])
  const chip = "rounded-lg bg-white/10 px-2.5 py-1 text-left text-xs hover:bg-white/20"

  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="fixed bottom-4 left-4 z-10 rounded-full bg-amber-500 px-4 py-2 text-sm font-semibold text-white shadow-lg">
        Scanner simulator
      </button>
    )
  }
  return (
    <div className="fixed bottom-4 left-4 z-10 w-[420px] space-y-2 rounded-2xl bg-slate-800 p-3 text-white shadow-2xl">
      <div className="flex items-center gap-3">
        <span className="font-semibold">Scanner simulator</span>
        <select value={speed} onChange={(e) => setSpeed(e.target.value as Speed)} className="rounded bg-white/10 px-2 py-1 text-sm">
          <option value="scanner">Scanner speed (5 ms/key)</option>
          <option value="typing">Human typing (120 ms/key)</option>
        </select>
        <span className="flex-1" />
        <button onClick={() => setOpen(false)} className="text-slate-400 hover:text-white">✕</button>
      </div>
      <div className="max-h-56 space-y-1 overflow-y-auto pr-1">
        {products.map((p) => (
          <button key={p.id} onMouseDown={keepFocus} onClick={() => p.barcode && scan(p.barcode)} title={p.name} className={`${chip} flex w-full gap-2`}>
            <span className="min-w-0 flex-1 truncate">{p.name}</span>
            <span className="font-mono text-slate-400">{p.barcode}</span>
          </button>
        ))}
      </div>
      <button onMouseDown={keepFocus} onClick={() => scan("2999999999991")} className={`${chip} w-full text-red-300`}>Unknown product 2999999999991</button>
      <div className="flex gap-2">
        <input value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="Any barcode" className="flex-1 rounded-lg bg-white/10 px-3 py-1.5 text-sm outline-none" />
        <button disabled={!custom} onClick={() => scan(custom)} className="rounded-lg bg-amber-500 px-3 py-1.5 text-sm font-semibold disabled:opacity-40">Scan</button>
      </div>
      <p className="text-xs text-slate-400">Keys go to whatever has focus, like a real scanner. Click the barcode box first to test that path.</p>
    </div>
  )
}
