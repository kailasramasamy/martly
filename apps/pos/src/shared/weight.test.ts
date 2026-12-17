import { test } from "node:test"
import assert from "node:assert/strict"
import { billTotals, lineTotals } from "./billing"
import { parseQtyPrefix } from "./cartKeys"
import { EscPosBuilder } from "./escpos/encoder"
import { items } from "./receipt"
import { refundTotals } from "./refunds"
import { DEFAULT_SETTINGS } from "./defaults"
import { amountPaise, kilosText, parseKilos, pieces, rateText, typedQty } from "./weight"

const tomato = { id: "t", barcode: null, name: "Tomato", nameTa: null, hsn: "0702", gstRate: 5, pricePaise: 4000, byWeight: true, mrpPaise: null, second: null }
const soap = { ...tomato, id: "s", name: "Soap", byWeight: false }

test("kilos are typed with up to 3 decimals; grams typed by mistake are refused", () => {
  assert.deepEqual(["1.250", "0.75", ".5", "2", "2.", "50", "1.001", "0.001"].map(parseKilos), [1250, 750, 500, 2000, 2000, 50000, 1001, 1])
  for (const wrong of ["", "0", "0.000", "1.2505", "-1", "1,5", "abc", "1e1", "."]) assert.match(String(parseKilos(wrong)), /kilos/, wrong)
  for (const grams of ["750", "50.001"]) assert.match(String(parseKilos(grams)), /Over 50 kg.*0\.750/)
})

test("the number before * is kilos for a weighed item, and a whole number for others", () => {
  assert.deepEqual(parseQtyPrefix("1.250*tomato"), { qty: 1.25, rest: "tomato" })
  assert.deepEqual(parseQtyPrefix(".5*"), { qty: 0.5, rest: "" })
  assert.equal(parseQtyPrefix("1.2505*").qty, null)
  assert.equal(typedQty(tomato, 1.25), 1250)
  assert.match(String(typedQty(tomato, 750)), /Over 50 kg/)
  assert.equal(typedQty(soap, 6), 6)
  assert.match(String(typedQty(soap, 1.5)), /Soap is sold by the piece/)
})

test("a weight is priced by the kilo to the nearest paisa and counts as one item", () => {
  assert.equal(amountPaise(tomato, 1250), 5000)
  assert.equal(amountPaise({ ...tomato, pricePaise: 3333 }, 755), 2516)
  assert.deepEqual([pieces(tomato, 1250), pieces(tomato, 0), pieces(soap, 3)], [1, 0, 3])
  const { itemCount, grossPaise } = billTotals([{ product: tomato, qty: 1250 }, { product: soap, qty: 2 }])
  assert.deepEqual([itemCount, grossPaise], [3, 13000])
  assert.deepEqual([kilosText(1250), rateText(tomato), rateText(soap)], ["1.250 kg", "40.00/kg", "40.00"])
})

test("a weight returned in parts gives back exactly what it cost, one item each time", () => {
  const lines = [{ product: { ...tomato, pricePaise: 3333 }, qty: 1255 }]
  let before = 0
  let paid = 0
  for (const part of [333, 333, 589]) {
    const totals = refundTotals(lines, [before], [part])
    assert.equal(totals.itemCount, 1)
    before += part
    paid += totals.grossPaise
  }
  assert.equal(paid, lineTotals(lines[0]).amountPaise)
})

test("the receipt shows the weight, the price per kilo and the amount within the paper", () => {
  for (const charsPerLine of [32, 48]) {
    const esc = new EscPosBuilder()
    items({ esc, width: charsPerLine, printer: { ...DEFAULT_SETTINGS.printer, charsPerLine }, rasterize: null }, [{ product: tomato, qty: 12250 }])
    const text = Buffer.from(esc.build()).toString("latin1")
    assert.match(text, /12\.250 kg +40\.00 +490\.00/)
    for (const line of text.split("\n")) assert.ok(line.length <= charsPerLine, line)
  }
})
