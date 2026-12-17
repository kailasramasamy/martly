import { test } from "node:test"
import assert from "node:assert/strict"
import { DEFAULT_SETTINGS } from "./defaults"
import { settingsProblem } from "./settings"

const withCode = (counterCode: string) => ({ ...DEFAULT_SETTINGS, store: { ...DEFAULT_SETTINGS.store, counterCode } })

test("a new counter has no code until someone gives it one", () => {
  assert.match(settingsProblem(DEFAULT_SETTINGS) ?? "", /its own code/)
  assert.equal(settingsProblem(withCode("C2")), null)
  for (const bad of ["", "c1", "COUNTER1", "C/1"]) assert.ok(settingsProblem(withCode(bad)), bad)
})

test("printer sizes that would break a receipt are refused", () => {
  const base = withCode("C1")
  for (const patch of [{ charsPerLine: 0 }, { charsPerLine: 3 }, { paperDots: 0 }, { transport: "tcp" as const, port: 0 }]) {
    assert.ok(settingsProblem({ ...base, printer: { ...base.printer, ...patch } }), JSON.stringify(patch))
  }
})

test("the shop's details may be left empty, but not be wrong", () => {
  const base = withCode("C1")
  const store = (patch: object) => settingsProblem({ ...base, store: { ...base.store, ...patch } })
  assert.equal(store({ phone: "04342 123456", email: "psb@gmail.com", website: "https://psbstores.in", fssai: "12345678901234" }), null)
  assert.match(store({ phone: "call me" }) ?? "", /phone/)
  assert.match(store({ email: "psb.gmail.com" }) ?? "", /email/)
  assert.match(store({ website: "psb stores" }) ?? "", /website/)
  assert.match(store({ fssai: "1234" }) ?? "", /14 digits/)
})
