import { test } from "node:test"
import assert from "node:assert/strict"
import { billTotals } from "./billing"
import { DEFAULT_SETTINGS } from "./defaults"
import { applyDiscounts } from "./discounts"
import { decodeEscPos } from "./escpos/decoder"
import { buildReceipt, dottedDivider, itemRow, twoColumns, withDrawerKick, wrapWords } from "./receipt"

const product = { id: "p1", barcode: "1", name: "Toor Dal 1kg", nameTa: "துவரம் பருப்பு", hsn: "0713", gstRate: 5, pricePaise: 16500, byWeight: false, mrpPaise: null, second: null }

test("two columns fill the exact width", () => {
  assert.equal(twoColumns("Item", "10.00", 12), "Item   10.00")
  assert.equal(twoColumns("A very long item name", "10.00", 12), "A very 10.00")
})

test("receipt decodes and no text line exceeds the paper width", () => {
  const lines = [{ product, qty: 2 }]
  const data = { invoiceNo: "C1/2627/000001", createdAt: new Date(), lines, totals: billTotals(lines), payments: [{ method: "cash" as const, amountPaise: 50000 }] }
  const { printer, store } = DEFAULT_SETTINGS
  const ops = decodeEscPos(buildReceipt(data, store, printer, null))
  const texts = ops.flatMap((op) => (op.type === "text" ? [op] : []))
  assert.ok(texts.some((op) => op.text.includes("C1/2627/000001")))
  assert.ok(texts.every((op) => op.text.length <= printer.charsPerLine))
  assert.deepEqual(ops.at(-1), { type: "cut" }, "a receipt alone (and so a reprint) never opens the drawer")
  assert.deepEqual(decodeEscPos(withDrawerKick(buildReceipt(data, store, printer, null))).slice(-2), [{ type: "cut" }, { type: "drawer" }])
})

test("each part paid is printed; change only when cash was handed over", () => {
  const lines = [{ product, qty: 2 }]
  const texts = (payments: { method: "cash" | "upi" | "card"; amountPaise: number; reference?: string }[]) => {
    const data = { invoiceNo: "C1/2627/000009", createdAt: new Date(), lines, totals: billTotals(lines), payments }
    const ops = decodeEscPos(buildReceipt(data, DEFAULT_SETTINGS.store, DEFAULT_SETTINGS.printer, null))
    return ops.flatMap((op) => (op.type === "text" && /^(Paid|Change)/.test(op.text) ? [op.text.replace(/\s+/g, " ")] : []))
  }
  assert.deepEqual(texts([{ method: "cash", amountPaise: 10000 }, { method: "upi", amountPaise: 20000, reference: "4821" }, { method: "cash", amountPaise: 5000 }]),
    ["Paid Cash 100.00", "Paid UPI 4821 200.00", "Paid Cash 50.00", "Change 20.00"])
  assert.deepEqual(texts([{ method: "card", amountPaise: 33000 }]), ["Paid Card 330.00"])
})

test("names wrap at spaces, and a word longer than the line is broken", () => {
  assert.deepEqual(wrapWords("Apsara Exercise Notebook Double Line 92 pages", 20), ["Apsara Exercise", "Notebook Double Line", "92 pages"])
  assert.deepEqual(wrapWords("ABCDEFGHIJ", 4), ["ABCD", "EFGH", "IJ"])
})

test("qty, rate and amount line up under the header", () => {
  const header = itemRow("#  Item", "Qty", "Rate", "Amount", 42)
  const row = itemRow("   HSN 22029921 18%", "12", "1234.00", "14808.00", 42)
  assert.equal(header.length, 42)
  assert.equal(row.length, 42)
  assert.equal(row.indexOf("14808.00") + "14808.00".length, header.indexOf("Amount") + "Amount".length)
  assert.equal(row.indexOf("12") + 2, header.indexOf("Qty") + 3)
})

test("long names are printed in full over several lines, numbered, with HSN spaces removed", () => {
  const long = { ...product, id: "p2", name: "Apsara Exercise Notebook Double Line 92 pages Extra Long", hsn: "2202 99 21" }
  const lines = [{ product, qty: 1 }, { product: long, qty: 3 }]
  const data = { invoiceNo: "C1/2627/000002", createdAt: new Date(), lines, totals: billTotals(lines), payments: [{ method: "cash" as const, amountPaise: 100000 }] }
  const { printer, store } = DEFAULT_SETTINGS
  const texts = decodeEscPos(buildReceipt(data, store, printer, null)).flatMap((op) => (op.type === "text" ? [op.text] : []))
  assert.ok(texts.every((t) => t.length <= printer.charsPerLine))
  assert.ok(texts.some((t) => t.startsWith(" 2 Apsara")))
  assert.ok(texts.some((t) => t.startsWith("   ") && t.includes("Extra Long")), "continuation line is indented")
  assert.ok(texts.some((t) => t.includes("HSN 22029921 0%") || t.includes("HSN 22029921 5%")))
})

test("a dotted divider separates items, but not before the first or after the last", () => {
  const lines = [1, 2, 3].map((n) => ({ product: { ...product, id: `p${n}` }, qty: 1 }))
  const data = { invoiceNo: "C1/2627/000003", createdAt: new Date(), lines, totals: billTotals(lines), payments: [{ method: "cash" as const, amountPaise: 100000 }] }
  const { printer, store } = DEFAULT_SETTINGS
  const rasters = decodeEscPos(buildReceipt(data, store, printer, null)).filter((op) => op.type === "image")
  assert.equal(rasters.length, 2)
  const divider = dottedDivider(512)
  assert.equal(divider.height, 12)
  assert.equal(divider.data.filter((b) => b !== 0).length, 64, "a single dotted row across 512 dots")
})

test("large quantities and amounts never run into each other or cut the GST rate", () => {
  const lines = [{ product: { ...product, hsn: "22029921", gstRate: 18, pricePaise: 33300 }, qty: 5000 }]
  const data = { invoiceNo: "C1/2627/000010", createdAt: new Date(), lines, totals: billTotals(lines), payments: [] }
  const ops = decodeEscPos(buildReceipt(data, DEFAULT_SETTINGS.store, DEFAULT_SETTINGS.printer, null))
  const texts = ops.flatMap((op) => (op.type === "text" ? [op.text] : []))
  assert.ok(texts.includes("   HSN 22029921 18%"))
  assert.ok(texts.some((t) => /^ +5000 +333\.00 1665000\.00$/.test(t) && t.length === 42), texts.join("\n"))
})

test("only a copy is marked DUPLICATE", () => {
  const lines = [{ product, qty: 1 }]
  const data = { invoiceNo: "C1/2627/000011", createdAt: new Date(), lines, totals: billTotals(lines), payments: [] }
  const has = (duplicate: boolean) =>
    decodeEscPos(buildReceipt({ ...data, duplicate }, DEFAULT_SETTINGS.store, DEFAULT_SETTINGS.printer, null)).some((op) => op.type === "text" && op.text.includes("DUPLICATE"))
  assert.equal(has(true), true)
  assert.equal(has(false), false)
})

test("a bill shows the shop's phone, email, website and FSSAI number, and its own last lines", () => {
  const store = { ...DEFAULT_SETTINGS.store, phone: "04342 123456", email: "psb@gmail.com", website: "psbstores.in", fssai: "12345678901234", footer: "Come again soon", footerTa: "", printReturnRule: true }
  const text = Buffer.from(buildReceipt({ invoiceNo: "C1/2627/000002", createdAt: new Date(), lines: [{ product, qty: 1 }], totals: billTotals([{ product, qty: 1 }]), payments: [{ method: "cash", amountPaise: 20000 }] }, store, DEFAULT_SETTINGS.printer, null)).toString("latin1")
  for (const part of ["Ph: 04342 123456 | psb@gmail.com", "psbstores.in", "FSSAI Lic. No: 12345678901234", "Returns within 7 days with this bill", "Come again soon"]) assert.ok(text.includes(part), part)
  assert.ok(!text.includes("Visit again"))
})

test("a discounted item shows its full amount, then the discount; the totals show it and You saved counts it", () => {
  const lines = applyDiscounts([{ product, qty: 2, discount: { pct: 10 } }], null)
  const data = { invoiceNo: "C1/2627/000002", createdAt: new Date(), lines, totals: billTotals(lines), payments: [{ method: "cash" as const, amountPaise: 30000 }] }
  const { printer, store } = DEFAULT_SETTINGS
  for (const charsPerLine of [32, 48]) {
    const out = decodeEscPos(buildReceipt(data, store, { ...printer, charsPerLine }, null)).flatMap((op) => (op.type === "text" ? [op.text] : []))
    assert.ok(out.some((t) => /330\.00$/.test(t)), "2 × 165.00 before the discount")
    assert.ok(out.some((t) => /^\s+Discount\s+-33\.00$/.test(t)))
    assert.ok(out.some((t) => /^Discount\s+-33\.00$/.test(t)))
    assert.ok(out.some((t) => /^You saved\s+33\.00$/.test(t)))
    assert.ok(out.every((t) => t.length <= charsPerLine))
  }
})

test("a business bill names the buyer, their GSTIN and state, and the place of supply", () => {
  const lines = [{ product, qty: 1 }]
  const buyer = { gstin: "27AAPFU0939F1ZV", name: "Sri Murugan Traders", address: "12 Market Road, Pune" }
  const data = { invoiceNo: "C1/2627/000003", createdAt: new Date(), lines, totals: billTotals(lines), payments: [{ method: "cash" as const, amountPaise: 20000 }], buyer }
  const { printer, store } = DEFAULT_SETTINGS
  for (const charsPerLine of [32, 48]) {
    const out = decodeEscPos(buildReceipt(data, { ...store, gstin: "33AAACR4849R1ZS" }, { ...printer, charsPerLine }, null)).flatMap((op) => (op.type === "text" ? [op.text] : []))
    for (const part of ["Bill to: Sri Murugan Traders", "12 Market Road", "GSTIN: 27AAPFU0939F1ZV", "Maharashtra (27)", "Place of supply: Tamil Nadu (33)"]) assert.ok(out.some((t) => t.includes(part)), part)
    assert.ok(out.every((t) => t.length <= charsPerLine), out.find((t) => t.length > charsPerLine))
  }
})

test("a customer's bill shows their name and only the last 4 digits of the number", () => {
  const lines = [{ product, qty: 1 }]
  const data = { invoiceNo: "C1/2627/000004", createdAt: new Date(), lines, totals: billTotals(lines), payments: [{ method: "cash" as const, amountPaise: 20000 }], customer: { phone: "9876543210", name: "Lakshmi" } }
  const out = decodeEscPos(buildReceipt(data, DEFAULT_SETTINGS.store, DEFAULT_SETTINGS.printer, null)).flatMap((op) => (op.type === "text" ? [op.text] : [])).join("\n")
  assert.ok(out.includes("Customer: Lakshmi XXXXXX3210"))
  assert.ok(!out.includes("98765"), "the rest of the number isn't printed")
})

test("a bill paid partly with points shows them, the change on the money part, and the balance", () => {
  const lines = [{ product, qty: 1 }]
  const totals = billTotals(lines)
  const data = { invoiceNo: "C1/2627/000005", createdAt: new Date(), lines, totals, payments: [{ method: "cash" as const, amountPaise: totals.payablePaise }], points: { spent: 10, earned: 0, balance: 4 } }
  const out = decodeEscPos(buildReceipt(data, DEFAULT_SETTINGS.store, DEFAULT_SETTINGS.printer, null)).flatMap((op) => (op.type === "text" ? [op.text] : []))
  assert.ok(out.some((t) => /^Paid with 10 points\s+10\.00$/.test(t)))
  assert.ok(out.some((t) => /^Change\s+10\.00$/.test(t)), "₹10 of it was points")
  assert.ok(out.some((t) => /^Points earned: 0\s+Balance: 4$/.test(t)))
})
