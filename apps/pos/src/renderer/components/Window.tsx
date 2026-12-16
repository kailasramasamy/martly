import type { KeyboardEvent, ReactNode } from "react"
import { keepFocus } from "../lib/focus"

interface Props {
  title: string
  /** Hides the billing screen behind it */
  solid?: boolean
  width?: string
  /** Keys by name, e.g. F8 or Escape; a held key acts once */
  keys?: Record<string, () => void>
  children: ReactNode
}

export function Window({ title, solid = false, width = "w-[560px]", keys = {}, children }: Props) {
  const onKeyDown = (e: KeyboardEvent) => {
    if (!(e.key in keys)) return
    e.preventDefault() // handled here; the cart must not act on it too
    if (!e.repeat) keys[e.key]()
  }
  return (
    <div className={`fixed inset-0 z-20 flex items-center justify-center ${solid ? "bg-slate-900" : "bg-slate-900/50"}`} onMouseDown={keepFocus} onKeyDown={onKeyDown}>
      <div className={`flex max-h-[92vh] max-w-[95vw] flex-col overflow-hidden rounded-2xl bg-white shadow-xl ${width}`}>
        <h2 className="border-b border-slate-200 px-8 py-5 text-xl font-semibold">{title}</h2>
        {children}
      </div>
    </div>
  )
}

export const primaryButton = "rounded-xl bg-brand px-5 py-3 text-lg font-bold text-white hover:bg-brand-dark disabled:bg-slate-300"
export const plainButton = "rounded-xl border border-slate-300 px-5 py-3 hover:bg-slate-50 disabled:text-slate-300"
export const textInput = "mt-1 w-full rounded-xl border-2 border-slate-200 px-4 py-3 text-lg outline-none focus:border-brand"
