import type { ReactNode } from "react"

export const inputClass = "mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-brand"

export function Field({ label, wide = false, children }: { label: string; wide?: boolean; children: ReactNode }) {
  return (
    <label className={`block text-sm ${wide ? "col-span-2" : ""}`}>
      <span className="text-slate-500">{label}</span>
      {children}
    </label>
  )
}

export const text = (value: string, onChange: (v: string) => void, placeholder = "") => (
  <input className={inputClass} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
)

export const num = (value: number, onChange: (v: number) => void) => (
  <input className={inputClass} type="number" value={value} onChange={(e) => onChange(Number(e.target.value))} />
)

export function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="col-span-2 flex items-center gap-3 text-sm">
      <input type="checkbox" className="h-5 w-5 accent-brand" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  )
}

/** A heading above a group of fields */
export function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h3 className="font-semibold text-slate-700">{title}</h3>
      <div className="grid grid-cols-2 gap-3">{children}</div>
    </section>
  )
}
