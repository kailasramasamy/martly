import type { ReactNode } from "react"
import { formatRupees } from "../../../shared/billing"
import { METHOD_LABEL, type PaymentMethod } from "../../../shared/payments"
import { averageBillPaise, billsText, hourText, netPaise, salesPaise, type HourSales, type SalesReport } from "../../../shared/salesReport"
import { qtyText } from "../../../shared/weight"

const METHODS = Object.keys(METHOD_LABEL) as PaymentMethod[]
const rupees = (paise: number) => `${paise < 0 ? "−" : ""}₹${formatRupees(Math.abs(paise))}`

interface Props {
  report: SalesReport
  byQty: boolean
  onToggle: () => void
}

export function SalesFigures({ report, byQty, onToggle }: Props) {
  if ([report.billCount, report.returns.count, report.undone.count, report.cancelled.count].every((n) => n === 0)) {
    return <p className="p-12 text-center text-lg text-slate-500">Nothing was sold on this counter on these days</p>
  }
  return (
    <div className="space-y-4">
      <Headlines report={report} />
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-4">
          <Payments report={report} />
          <People report={report} />
          <Hours hours={report.hours} />
        </div>
        <TopItems report={report} byQty={byQty} onToggle={onToggle} />
      </div>
    </div>
  )
}

function Headlines({ report }: { report: SalesReport }) {
  const { returns, undone } = report
  const average = averageBillPaise(report)
  const figures: [string, string, string][] = [
    ["Net sales", rupees(netPaise(report)), "after money given back"],
    ["Sales", rupees(salesPaise(report)), billsText(report.billCount)],
    ["Average bill", average === null ? "–" : rupees(average), "without cancelled bills"],
    ["Returns", rupees(returns.paise - undone.paise), `${returns.count} made${undone.count > 0 ? `, ${undone.count} undone` : ""}`],
    ["Cancelled", rupees(report.cancelled.paise), billsText(report.cancelled.count)],
  ]
  return (
    <div className="grid grid-cols-5 gap-3">
      {figures.map(([label, value, note], i) => (
        <div key={label} className={`rounded-xl px-4 py-3 ${i === 0 ? "bg-brand/10" : "bg-slate-50"}`}>
          <div className="text-sm text-slate-600">{label}</div>
          <div className="text-xl font-bold">{value}</div>
          <div className="text-xs text-slate-500">{note}</div>
        </div>
      ))}
    </div>
  )
}

function Panel({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-slate-200 px-4 py-3">
      <h3 className="pb-1 font-semibold">{title}</h3>
      {children}
    </section>
  )
}

interface TableProps {
  /** The first column is a name, the others numbers */
  columns: string[]
  rows: { key: string; cells: ReactNode[] }[]
}

function Table({ columns, rows }: TableProps) {
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="text-slate-500">
          {columns.map((c, i) => <th key={c} className={`py-1 font-normal ${i === 0 ? "text-left" : "pl-3 text-right"}`}>{c}</th>)}
        </tr>
      </thead>
      <tbody>
        {rows.map(({ key, cells }) => (
          <tr key={key} className="border-t border-slate-100">
            {cells.map((cell, i) => <td key={columns[i]} className={`py-1.5 ${i === 0 ? "" : "whitespace-nowrap pl-3 text-right tabular-nums"}`}>{cell}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function Payments({ report: { sales, refunds, points } }: { report: SalesReport }) {
  const rows = METHODS.map((m) => ({ key: m as string, cells: [METHOD_LABEL[m], rupees(sales[m]), rupees(refunds[m]), rupees(sales[m] - refunds[m])] }))
  if (points.paid + points.back > 0) rows.push({ key: "points", cells: ["Points", rupees(points.paid), rupees(points.back), rupees(points.paid - points.back)] })
  return <Panel title="Payments"><Table columns={["Paid by", "Received", "Given back", "Net"]} rows={rows} /></Panel>
}

function People({ report: { people } }: { report: SalesReport }) {
  const rows = people.map((p) => ({ key: p.name ?? "", cells: [p.name ?? "Before logins", p.billCount, p.phoneBills, rupees(p.soldPaise), rupees(p.givenBackPaise)] }))
  return <Panel title="Cashiers"><Table columns={["Name", "Bills", "With phone", "Sales", "Given back"]} rows={rows} /></Panel>
}

/** Every bar has its figures beside it, so there is nothing more to point at. */
function Hours({ hours }: { hours: HourSales[] }) {
  if (hours.length === 0) return null
  const most = Math.max(...hours.map((h) => h.paise), 1)
  return (
    <Panel title="Sales by hour">
      <ul className="space-y-1.5 text-sm">
        {hours.map((h) => (
          <li key={h.hour} className="flex items-center gap-3">
            <span className="w-28 whitespace-nowrap">{hourText(h.hour)}</span>
            <span className="h-3 flex-1"><span className="block h-full rounded-r bg-brand" style={{ width: `${(h.paise / most) * 100}%` }} /></span>
            <span className="w-14 text-right text-slate-500 tabular-nums">{billsText(h.billCount)}</span>
            <span className="w-24 text-right tabular-nums">{rupees(h.paise)}</span>
          </li>
        ))}
      </ul>
    </Panel>
  )
}

function TopItems({ report, byQty, onToggle }: Props) {
  const items = byQty ? report.topByQty : report.topByAmount
  const title = (
    <span className="flex items-center justify-between">
      Top items by {byQty ? "number sold" : "amount"}
      <button tabIndex={-1} onClick={onToggle} className="rounded-lg border border-slate-300 px-3 py-1 text-sm font-normal hover:bg-slate-50">By {byQty ? "amount" : "number sold"} (Tab)</button>
    </span>
  )
  return <Panel title={title}><Table columns={["Item", "Sold", "Amount"]} rows={items.map((i) => ({ key: `${i.productId}${i.byWeight}`, cells: [i.name, qtyText(i, i.qty), rupees(i.paise)] }))} /></Panel>
}
