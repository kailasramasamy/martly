import { test } from "node:test"
import assert from "node:assert/strict"
import { ipcErrorMessage } from "./errors"

test("strips Electron's IPC wrapper from error messages", () => {
  const err = new Error("Error invoking remote method 'pos:print': Error: Printer at 127.0.0.1:9100 is switched off")
  assert.equal(ipcErrorMessage(err), "Printer at 127.0.0.1:9100 is switched off")
})

test("keeps the custom error name", () => {
  const err = new Error("Error invoking remote method 'pos:save-sale': InvalidSaleError: Bill has no items")
  assert.equal(ipcErrorMessage(err), "Bill has no items")
})

test("leaves plain messages alone", () => {
  assert.equal(ipcErrorMessage("boom"), "boom")
})
