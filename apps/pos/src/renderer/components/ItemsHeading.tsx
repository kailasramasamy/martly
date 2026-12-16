/** Above a bill's items: how many, and which keys browse them. */
export function ItemsHeading({ count, active, onClick }: { count: number; active: boolean; onClick: () => void }) {
  return (
    <div onClick={onClick} className={`flex cursor-pointer justify-between px-5 py-2 text-sm ${active ? "bg-amber-50 font-semibold text-slate-900 shadow-[inset_4px_0_0_#f59e0b]" : "bg-slate-50 text-slate-500"}`}>
      <span>{count} {count === 1 ? "item" : "items"}</span>
      <span>{active ? "↑ ↓ scroll · Tab back to the bills" : "Browse items (Tab)"}</span>
    </div>
  )
}
