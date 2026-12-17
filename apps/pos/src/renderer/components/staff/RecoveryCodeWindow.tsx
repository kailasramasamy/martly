import { codeText } from "../../../shared/recoverySlip"
import { primaryButton, Window } from "../Window"

/** The new recovery code, shown this once while it prints */
export function RecoveryCodeWindow({ code, onDone }: { code: string; onDone: () => void }) {
  return (
    <Window title="Manager recovery code" solid keys={{ Enter: onDone }}>
      <div className="space-y-5 p-8">
        <p className="text-slate-600">If a manager forgets their PIN: on the login screen press F2, type this code and choose a new PIN. It works once.</p>
        <p data-recovery className="rounded-xl bg-slate-100 py-5 text-center font-mono text-4xl font-bold tracking-wider">{codeText(code)}</p>
        <p className="text-slate-600">It's printing. Keep the paper in a safe place, away from the counter. If the printer is off, write the code down now: it can't be shown again.</p>
        <button autoFocus onClick={onDone} className={`${primaryButton} w-full`}>I've kept it (Enter)</button>
      </div>
    </Window>
  )
}
