import { useMemo } from "react"
import { billTotals } from "../../../shared/billing"
import { isUpiId } from "../../../shared/payments"
import { buildReceipt } from "../../../shared/receipt"
import type { PosSettings, PrinterConfig, PrinterTransport, Product, StoreInfo } from "../../../shared/types"
import { rasterizeText } from "../../lib/raster"
import { ReceiptPreview } from "../ReceiptPreview"
import { Check, Field, Group, inputClass, num, text } from "./fields"

interface StoreProps {
  store: StoreInfo
  setStore: (patch: Partial<StoreInfo>) => void
}

export function StoreTab({ store, setStore }: StoreProps) {
  return (
    <Group title="The shop, as printed at the top of each bill">
      <Field label="Store name">{text(store.name, (name) => setStore({ name }))}</Field>
      <Field label="Store name (Tamil)">{text(store.nameTa, (nameTa) => setStore({ nameTa }))}</Field>
      <Field label="Address" wide>{text(store.address, (address) => setStore({ address }), "12 Main Road, Dharmapuri 636701")}</Field>
      <Field label="Phone">{text(store.phone, (phone) => setStore({ phone }), "04342 123456")}</Field>
      <Field label="Email">{text(store.email, (email) => setStore({ email: email.trim() }), "psbstores@gmail.com")}</Field>
      <Field label="Website">{text(store.website, (website) => setStore({ website: website.trim() }), "psbstores.in")}</Field>
      <Field label="GSTIN">{text(store.gstin, (gstin) => setStore({ gstin: gstin.trim().toUpperCase() }))}</Field>
      <Field label="FSSAI licence number (14 digits)">{text(store.fssai, (fssai) => setStore({ fssai: fssai.replace(/\D/g, "") }))}</Field>
    </Group>
  )
}

export function ReceiptTab({ store, setStore }: StoreProps) {
  return (
    <Group title="The end of each bill">
      <Field label="Last line" wide>{text(store.footer, (footer) => setStore({ footer }), "Thank you! Visit again")}</Field>
      <Field label="Last line in Tamil" wide>{text(store.footerTa, (footerTa) => setStore({ footerTa }))}</Field>
      <Check label={`Print "Returns within ${store.returnDays} days with this bill" (days are on the Counter tab)`} checked={store.printReturnRule} onChange={(printReturnRule) => setStore({ printReturnRule })} />
    </Group>
  )
}

export function CounterTab({ store, setStore }: StoreProps) {
  return (
    <>
      <Group title="This counter">
        <Field label="Counter code (different on every counter)">{text(store.counterCode, (counterCode) => setStore({ counterCode: counterCode.trim().toUpperCase() }))}</Field>
        <Field label="UPI ID for the payment QR">
          {text(store.upiId, (upiId) => setStore({ upiId: upiId.trim() }), "psbstores@okaxis")}
          {store.upiId && !isUpiId(store.upiId) && <span className="text-xs text-red-600">Doesn't look like a UPI ID (name@bank)</span>}
        </Field>
      </Group>
      <Group title="Rules">
        <Field label="Days for returns (after that, the manager decides)">{num(store.returnDays, (returnDays) => setStore({ returnDays }))}</Field>
        <Field label="Cash short or extra without a manager (₹)">{num(store.cashLimit, (cashLimit) => setStore({ cashLimit }))}</Field>
        <Field label="Discount on a bill without a manager (%)">{num(store.discountLimitPct, (discountLimitPct) => setStore({ discountLimitPct }))}</Field>
        <Check label="Ask for the customer's phone on every bill (Enter skips it)" checked={store.askPhone} onChange={(askPhone) => setStore({ askPhone })} />
      </Group>
      <Group title="Points (1 point = ₹1; kept on this counter until Martly sync)">
        <Check label="Customers earn and spend points" checked={store.pointsOn} onChange={(pointsOn) => setStore({ pointsOn })} />
        <Field label="Points for every ₹100 paid">{num(store.pointsPerHundred, (pointsPerHundred) => setStore({ pointsPerHundred }))}</Field>
        <Field label="Least points to spend at a time">{num(store.pointsMinSpend, (pointsMinSpend) => setStore({ pointsMinSpend }))}</Field>
        <Field label="Most of a bill paid with points (%)">{num(store.pointsMaxPct, (pointsMaxPct) => setStore({ pointsMaxPct }))}</Field>
      </Group>
    </>
  )
}

const TRANSPORTS: { value: PrinterTransport; label: string }[] = [
  { value: "preview", label: "Preview on screen (no printer)" },
  { value: "tcp", label: "Network printer (Ethernet, port 9100)" },
  { value: "device", label: "USB on Linux (/dev/usb/lp0)" },
  { value: "cups", label: "Raw print queue (CUPS, macOS/Linux)" },
]

export function PrinterTab({ printer, setPrinter }: { printer: PrinterConfig; setPrinter: (patch: Partial<PrinterConfig>) => void }) {
  return (
    <Group title="Receipt printer">
      <Field label="Printer connection" wide>
        <select className={inputClass} value={printer.transport} onChange={(e) => setPrinter({ transport: e.target.value as PrinterTransport })}>
          {TRANSPORTS.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
        </select>
      </Field>
      {printer.transport === "tcp" && <Field label="Printer IP">{text(printer.host, (host) => setPrinter({ host }))}</Field>}
      {printer.transport === "tcp" && <Field label="Port">{num(printer.port, (port) => setPrinter({ port }))}</Field>}
      {printer.transport === "device" && <Field label="Device path">{text(printer.devicePath, (devicePath) => setPrinter({ devicePath }))}</Field>}
      {printer.transport === "cups" && <Field label="Queue name">{text(printer.cupsQueue, (cupsQueue) => setPrinter({ cupsQueue }))}</Field>}
      <Field label="Paper width (dots)">{num(printer.paperDots, (paperDots) => setPrinter({ paperDots }))}</Field>
      <Field label="Characters per line">{num(printer.charsPerLine, (charsPerLine) => setPrinter({ charsPerLine }))}</Field>
    </Group>
  )
}

const sample = (id: string, name: string, nameTa: string, pricePaise: number, mrpPaise: number): Product => ({
  id, barcode: null, name, nameTa, hsn: "1006", gstRate: 5, pricePaise, byWeight: false, mrpPaise, second: null,
})
const SAMPLE_LINES = [
  { product: sample("a", "Ponni Rice 1kg", "பொன்னி அரிசி 1கி", 6200, 6800), qty: 2 },
  { product: sample("b", "Toor Dal 500g", "துவரம் பருப்பு 500கி", 8500, 8500), qty: 1 },
]

/** A made-up bill with these settings, as the printer would print it */
export function SampleReceipt({ settings }: { settings: PosSettings }) {
  const { store, printer } = settings
  const bytes = useMemo(() => {
    const totals = billTotals(SAMPLE_LINES)
    const data = { invoiceNo: `${store.counterCode || "C1"}/2627/000123`, createdAt: new Date(), lines: SAMPLE_LINES, totals, payments: [{ method: "cash" as const, amountPaise: 25_000 }], cashier: "Meena" }
    // the preview is never wrong about width: a bad number only shows once it is fixed
    return printer.charsPerLine >= 32 && printer.paperDots >= 200 ? buildReceipt(data, store, printer, rasterizeText) : null
  }, [store, printer])
  return (
    <div className="space-y-2">
      <p className="text-center text-sm text-slate-500">How a bill will look</p>
      {bytes && <ReceiptPreview bytes={bytes} printer={printer} />}
    </div>
  )
}
