interface Props {
  qty: number
  /** The count being typed for it, shown as an edit field until Enter */
  pending: number | null
  onChange: (delta: number) => void
}

/** A row's quantity between − and +. */
export function QtyStepper({ qty, pending, onChange }: Props) {
  const button = "h-9 w-9 rounded-lg bg-slate-100 text-lg font-semibold hover:bg-slate-200 active:bg-slate-300"
  return (
    <div className="flex items-center justify-center gap-3">
      <button tabIndex={-1} className={button} onClick={() => onChange(-1)} aria-label="Decrease">−</button>
      {pending === null ? <span className="w-8 text-center text-lg font-semibold tabular-nums">{qty}</span> : (
        <span className="flex min-w-16 items-baseline justify-center gap-1 rounded-lg border-2 border-amber-500 bg-white px-2 py-1 text-lg font-bold tabular-nums text-amber-800">
          {pending}
          <span className="text-xs font-normal text-amber-600">↵</span>
        </span>
      )}
      <button tabIndex={-1} className={button} onClick={() => onChange(1)} aria-label="Increase">+</button>
    </div>
  )
}
