import type { Ref } from "react"

interface Props {
  ref?: Ref<HTMLInputElement>
  label: string
  value: string
  onChange: (pin: string) => void
  autoFocus?: boolean
}

/** Digits only, never shown. */
export function PinBox({ ref, label, value, onChange, autoFocus }: Props) {
  return (
    <label className="block">
      <span className="text-sm text-slate-500">{label}</span>
      <input ref={ref} autoFocus={autoFocus} type="password" inputMode="numeric" autoComplete="off" maxLength={8} value={value} onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))}
        className="mt-1 w-full rounded-xl border-2 border-slate-200 px-4 py-3 text-2xl tracking-[0.4em] outline-none focus:border-brand" />
    </label>
  )
}
