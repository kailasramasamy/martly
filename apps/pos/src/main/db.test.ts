import { test } from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import Database from "better-sqlite3"
import { MIGRATIONS, openDatabase } from "./db"

test("a counter from before payments opens, with its bills carried over, even a ₹0 one", () => {
  const file = join(mkdtempSync(join(tmpdir(), "pos-db-")), "pos.db")
  const old = new Database(file)
  MIGRATIONS.slice(0, 3).forEach((sql) => old.exec(sql))
  old.pragma("user_version = 3")
  old.exec(`INSERT INTO products (id, barcode, name, hsn, gst_rate, price_paise) VALUES ('p', '1', 'Dal', '0713', 5, 5000);
    INSERT INTO sales VALUES ('paid', 'C1/2627/000001', '2026-12-15', 5000, 4762, 119, 119, 0, 5000, 5000);
    INSERT INTO sales VALUES ('free', 'C1/2627/000002', '2026-12-15', 0, 0, 0, 0, 0, 0, 0);
    INSERT INTO sale_lines VALUES ('paid', 1, 'p', 1, 5000);`)
  old.close()
  const db = openDatabase(file)
  assert.deepEqual(db.prepare("SELECT sale_id, method, amount_paise FROM sale_payments").all(), [{ sale_id: "paid", method: "cash", amount_paise: 5000 }])
  assert.deepEqual(db.prepare("SELECT name, hsn, gst_rate FROM sale_lines").get(), { name: "Dal", hsn: "0713", gst_rate: 5 })
  db.close()
})
