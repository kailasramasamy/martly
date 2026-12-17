import { test } from "node:test"
import assert from "node:assert/strict"
import { DEFAULT_SETTINGS } from "./defaults"
import { decodeEscPos } from "./escpos/decoder"
import { daysText, hourText, parseDays, PERIODS, type SalesReport } from "./salesReport"
import { buildSalesSlip } from "./salesSlip"

test("periods: weeks start on Monday, months on the 1st", () => {
  const on = (y: number, m: number, d: number) => PERIODS.map((p) => p.days(new Date(y, m - 1, d, 23, 30))).map((x) => [x.from, x.to])
  assert.deepEqual(on(2026, 12, 16), [["2026-12-16", "2026-12-16"], ["2026-12-15", "2026-12-15"], ["2026-12-14", "2026-12-16"], ["2026-12-01", "2026-12-16"]])
  assert.deepEqual(on(2027, 1, 3)[2], ["2026-12-28", "2027-01-03"], "a Sunday ends its week")
  assert.deepEqual(on(2027, 1, 1)[1], ["2026-12-31", "2026-12-31"])
})

test("typed dates", () => {
  const today = new Date(2026, 11, 16)
  assert.deepEqual(parseDays("1/12", " 15/12 ", today), { from: "2026-12-01", to: "2026-12-15" })
  assert.deepEqual(parseDays("5/12", "", today), { from: "2026-12-05", to: "2026-12-05" })
  assert.match(String(parseDays("15/12", "1/12", today)), /before the first/)
  assert.deepEqual(parseDays("1/12", "31/12", today), { from: "2026-12-01", to: "2026-12-16" }, "a month that isn't over stops today")
  assert.deepEqual(parseDays("1/1/2025", "31/1", today), { from: "2025-01-01", to: "2025-01-31" })
  assert.deepEqual(parseDays("25/12", "10/1", today), { from: "2025-12-25", to: "2026-01-10" })
  assert.deepEqual(parseDays("25/12", "10/1", new Date(2027, 0, 2, 9)), { from: "2026-12-25", to: "2027-01-02" })
  assert.deepEqual(parseDays("16/12", "", new Date(2026, 11, 16, 21)), { from: "2026-12-16", to: "2026-12-16" })
  assert.match(String(parseDays("20/12/2026", "", today)), /hasn't come/)
  assert.match(String(parseDays("1/12/2026", "15/12/2025", today)), /before the first/)
  for (const [from, to] of [["", ""], ["", "1/12"], ["31/2", ""], ["1/12", "x"], ["8901234567890", ""]]) assert.match(String(parseDays(from, to, today)), /Enter dates/)
  assert.equal(daysText({ from: "2026-12-05", to: "2026-12-05" }), "5 Dec 2026")
  assert.deepEqual([0, 11, 12, 23].map(hourText), ["12 am to 1 am", "11 am to 12 pm", "12 pm to 1 pm", "11 pm to 12 am"])
})

test("the printed summary fits the paper and adds up", () => {
  const item = { productId: "p", name: "Aashirvaad Superior MP Sharbati Whole Wheat Atta 10 kg", byWeight: false, qty: 12, paise: 660000 }
  const report: SalesReport = {
    days: { from: "2026-12-01", to: "2026-12-16" }, madeAt: new Date(2026, 11, 16, 21).toISOString(), billCount: 4, phoneBills: 1, points: { paid: 0, back: 0 }, sales: { cash: 500000, upi: 200000, card: 0 },
    returns: { count: 2, paise: 20000 }, undone: { count: 1, paise: 5000 }, cancelled: { count: 1, paise: 10000 }, refunds: { cash: 25000, upi: 0, card: 0 },
    people: [{ name: "Ravi", billCount: 4, phoneBills: 1, soldPaise: 700000, givenBackPaise: 25000 }], hours: [{ hour: 9, billCount: 3, paise: 690000 }], topByAmount: [item], topByQty: [item],
  }
  const { store, printer } = DEFAULT_SETTINGS
  for (const charsPerLine of [32, 48]) {
    const out = decodeEscPos(buildSalesSlip(report, store, { ...printer, charsPerLine }, null)).flatMap((op) => (op.type === "text" ? [op.text] : []))
    for (const line of [/^SALES SUMMARY$/, /^Sales \(4 bills\)\s+7,?000\.00$/, /^Returns \(2\)\s+-200\.00$/, /^Returns undone \(1\)\s+50\.00$/, /^Net sales\s+6,?750\.00$/, /^Average bill\s+2,?300\.00$/, /^ {2}Cash\s+4,?750\.00$/, /12 sold\s+6,?600\.00$/]) {
      assert.ok(out.some((t) => line.test(t)), `${line} in ${out.join("\n")}`)
    }
    assert.ok(out.every((t) => t.length <= charsPerLine && !t.includes("?")), out.find((t) => t.length > charsPerLine || t.includes("?")))
  }
})
