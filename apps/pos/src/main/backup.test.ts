import { test } from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync, readdirSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { backupName, backupWarning, isBackupDue, KEPT_BACKUPS, parseLastBillNo } from "../shared/backup"
import { DEFAULT_SETTINGS } from "../shared/defaults"
import { counterBackups } from "./backup"
import { listBills } from "./bills"
import { openDatabase } from "./db"
import { seedSampleProducts } from "./products"
import { saveSale } from "./sales"
import { saveSettings } from "./settings"
import { openShift, startShift } from "./shifts"
import { addStaff } from "./staff"

const DAY = new Date(2026, 11, 17, 21, 0)

function counter() {
  const dataDir = mkdtempSync(join(tmpdir(), "pos-data-"))
  const folder = mkdtempSync(join(tmpdir(), "pos-usb-"))
  const db = openDatabase(join(dataDir, "pos.db"))
  seedSampleProducts(db)
  saveSettings(db, { ...DEFAULT_SETTINGS, store: { ...DEFAULT_SETTINGS.store, counterCode: "C1" } })
  const meena = addStaff(db, { name: "Meena", role: "manager", pin: "1111" })
  startShift(db, meena.id, 0)
  const by = { staffId: meena.id, shiftId: openShift(db)?.id ?? "" }
  const productId = db.prepare("SELECT id FROM products LIMIT 1").pluck().get() as string
  const sell = () => saveSale(db, { lines: [{ productId, qty: 1 }], payments: [{ method: "cash", amountPaise: 100_000 }] }, "C1", by).invoiceNo
  return { db, dataDir, folder, sell, backups: counterBackups(db, dataDir) }
}

test("a backup is one checked file a day for each counter, and only the newest are kept", async () => {
  const { folder, backups, sell } = counter()
  await backups.setFolder(folder)
  sell()
  await backups.run(DAY)
  for (let i = 1; i <= KEPT_BACKUPS + 2; i++) writeFileSync(join(folder, backupName("C1", new Date(2026, 0, i))), "old")
  writeFileSync(join(folder, backupName("C2", new Date(2025, 0, 1))), "another counter's")
  writeFileSync(join(folder, "notes.db"), "not ours")
  await backups.run(DAY)
  const names = readdirSync(folder)
  assert.equal(names.filter((n) => n.startsWith("martly-pos-C1-")).length, KEPT_BACKUPS)
  assert.ok(names.includes(backupName("C1", DAY)) && names.includes("martly-pos-C2-2025-01-01.db") && names.includes("notes.db"))
  assert.ok(!names.some((n) => n.endsWith(".part")))
  const status = await backups.status()
  assert.deepEqual([status.at, status.error], [DAY.toISOString(), null])
  assert.equal((await backups.list())[0].name, backupName("C1", DAY))
})

test("a missing folder is noted, not thrown, and the last good copy is kept", async () => {
  const { folder, backups } = counter()
  await backups.setFolder(folder)
  const before = (await backups.status()).at
  await assert.rejects(backups.setFolder(join(folder, "nope")), /Choose a folder that exists/)
  const { db, dataDir } = counter()
  db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('backup', ?)").run(JSON.stringify({ folder: join(folder, "unplugged"), at: before, error: null }))
  const other = counterBackups(db, dataDir)
  await other.run(DAY)
  const status = await other.status()
  assert.match(status.error ?? "", /USB stick/)
  assert.equal(status.at, before)
  assert.equal(backupWarning(status, DAY), "Backup failed")
  assert.ok(isBackupDue(status, DAY))
})

test("restore brings the data back, keeps what was there, and never reuses a bill number", async () => {
  const { db, dataDir, folder, backups, sell } = counter()
  await backups.setFolder(folder)
  sell()
  await backups.run(DAY)
  sell()
  sell()
  const { nextInvoiceNo, savedAs } = await backups.restore({ name: backupName("C1", DAY), lastBillNo: 5, lastCreditNoteNo: 7 }, DAY)
  assert.equal(listBills(db, "").length, 1)
  assert.match(nextInvoiceNo ?? "", /^C1\/2627\/000006$/)
  assert.match(sell(), /000006$/)
  assert.equal(db.prepare("SELECT last_no FROM invoice_series WHERE series = 'C1/CN2627'").pluck().get(), 7)
  assert.ok(readdirSync(dataDir).includes(savedAs.split("/").at(-1) ?? ""))
  const saved = openDatabase(savedAs)
  assert.equal(listBills(saved, "").length, 3)
  saved.close()
  assert.equal((await backups.status()).folder, folder)
})

test("restore refuses another counter's file and a damaged one", async () => {
  const { folder, backups } = counter()
  await backups.setFolder(folder)
  writeFileSync(join(folder, backupName("C1", new Date(2026, 0, 1))), "not a database at all, just some text")
  await assert.rejects(backups.restore({ name: "martly-pos-C2-2026-01-01.db", lastBillNo: null, lastCreditNoteNo: null }), /isn't a backup of this counter/)
  await assert.rejects(backups.restore({ name: backupName("C1", new Date(2026, 0, 1)), lastBillNo: null, lastCreditNoteNo: null }), /not a database/)
})

test("when a backup is due and what managers are told", () => {
  const ok = { folder: "/usb", at: new Date(2026, 11, 17, 9).toISOString(), error: null, sameDisk: false }
  assert.equal(isBackupDue(ok, DAY), false)
  assert.equal(isBackupDue(ok, new Date(2026, 11, 18, 8)), true)
  assert.equal(backupWarning(ok, new Date(2026, 11, 18, 8)), null)
  assert.equal(backupWarning(ok, new Date(2026, 11, 18, 10)), "Backup is old")
  assert.equal(backupWarning({ ...ok, folder: null }, DAY), "No backup set up")
  assert.deepEqual(["31", "C1/2627/000031", " 000031 ", "C1/CN2627/000005", "0", "abc", "1234567"].map(parseLastBillNo), [31, 31, 31, 5, null, null, null])
})
