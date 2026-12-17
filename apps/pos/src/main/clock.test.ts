import { test } from "node:test"
import assert from "node:assert/strict"
import { counterClock, requireClock } from "./clock"
import { openDatabase } from "./db"
import { listProducts, seedSampleProducts } from "./products"
import { saveSale } from "./sales"
import { openShift, startShift } from "./shifts"
import { addStaff } from "./staff"

test("once a bill is saved, a clock set before it is refused", () => {
  const db = openDatabase(":memory:")
  seedSampleProducts(db)
  const meena = addStaff(db, { name: "Meena", role: "manager", pin: "1111" })
  assert.deepEqual(counterClock(db, new Date("2025-06-01")).problem?.includes("Fix the date"), true)
  requireClock(db)
  startShift(db, meena.id, 0)
  const [product] = listProducts(db)
  saveSale(db, { lines: [{ productId: product.id, qty: 1 }], payments: [{ method: "cash", amountPaise: 100_000 }] }, "C1", { staffId: meena.id, shiftId: openShift(db)?.id ?? "" })
  assert.throws(() => requireClock(db, new Date(Date.now() - 86_400_000)), /earlier than the last bill/)
  assert.match(counterClock(db, new Date(Date.now() + 5 * 86_400_000)).note ?? "", /the last bill was/)
})
