import { barcodeProblem } from "../shared/barcodes"
import type { ItemBarcode } from "../shared/itemChecks"
import type { Item } from "../shared/items"
import type { Db } from "./db"
import { getItem } from "./items"
import { PriceError, refuseOnBill } from "./products"

export interface CounterBarcode {
  id: string
  name: string
  barcode: string
}

interface Owner {
  id: string
  name: string
  barcode: string | null
  set_here: number
}

const ownerOf = (db: Db, code: string) =>
  db.prepare(`SELECT id, name, barcode, barcode_set_here AS set_here FROM products
    WHERE barcode = @code OR id = (SELECT product_id FROM extra_barcodes WHERE barcode = @code)`).get({ code }) as Owner | undefined

function listed(db: Db, productId: string): Owner {
  const row = db.prepare("SELECT id, name, barcode, barcode_set_here AS set_here FROM products WHERE id = ? AND unlisted_code IS NULL AND second_of IS NULL").get(productId) as Owner | undefined
  if (!row) throw new PriceError("Item not found")
  return row
}

export function itemBarcodes(db: Db, productId: string): ItemBarcode[] {
  const { barcode, set_here } = listed(db, productId)
  const extra = db.prepare("SELECT barcode FROM extra_barcodes WHERE product_id = ? ORDER BY added_at").pluck().all(productId) as string[]
  return [...(barcode ? [{ barcode, main: true, fromMartly: set_here === 0 }] : []), ...extra.map((code) => ({ barcode: code, main: false, fromMartly: false }))]
}

const record = (db: Db, productId: string, staffId: string, action: "add" | "remove", code: string, at: string) =>
  db.prepare("INSERT INTO barcode_changes (product_id, staff_id, old_barcode, new_barcode, changed_at, action) VALUES (?, ?, ?, ?, ?, ?)")
    .run(productId, staffId, action === "remove" ? code : null, code, at, action)

/** The pack's barcode: the main one when the item has none, else one more (old and new packs). Kept with who and when. */
export function addBarcode(db: Db, productId: string, barcode: string, staffId: string, now = new Date()): Item {
  const code = barcode.trim()
  const item = listed(db, productId)
  const problem = barcodeProblem(code)
  if (problem) throw new PriceError(problem)
  const other = ownerOf(db, code)
  if (other) throw new PriceError(other.id === productId ? "It has this barcode already" : `That barcode is on ${other.name}`)
  refuseOnBill(db, productId)
  db.transaction(() => {
    if (item.barcode === null) db.prepare("UPDATE products SET barcode = ?, barcode_set_here = 1 WHERE id = ?").run(code, productId)
    else db.prepare("INSERT INTO extra_barcodes (barcode, product_id, added_at) VALUES (?, ?, ?)").run(code, productId, now.toISOString())
    record(db, productId, staffId, "add", code, now.toISOString())
  })()
  return getItem(db, productId) as Item
}

/** One added on the counter by mistake; a main one removed hands over to the next. Martly's stays: fix it in Martly. */
export function removeBarcode(db: Db, productId: string, barcode: string, staffId: string, now = new Date()): Item {
  const item = listed(db, productId)
  const found = itemBarcodes(db, productId).find((b) => b.barcode === barcode)
  if (!found) throw new PriceError("It doesn't have this barcode")
  if (found.fromMartly) throw new PriceError("This barcode comes from Martly: change it there")
  refuseOnBill(db, productId)
  db.transaction(() => {
    db.prepare("DELETE FROM extra_barcodes WHERE barcode = ?").run(barcode)
    if (found.main) {
      const next = db.prepare("SELECT barcode FROM extra_barcodes WHERE product_id = ? ORDER BY added_at LIMIT 1").pluck().get(productId) as string | undefined
      db.prepare("DELETE FROM extra_barcodes WHERE barcode = ?").run(next ?? null)
      db.prepare("UPDATE products SET barcode = ?, barcode_set_here = ? WHERE id = ?").run(next ?? null, next ? 1 : 0, item.id)
    }
    record(db, productId, staffId, "remove", barcode, now.toISOString())
  })()
  return getItem(db, productId) as Item
}

/** Barcodes added on this counter, main or extra, as they are now */
export function counterBarcodes(db: Db): CounterBarcode[] {
  return db.prepare(`SELECT id, name, barcode FROM products WHERE barcode_set_here = 1
    UNION ALL SELECT p.id, p.name, x.barcode FROM extra_barcodes x JOIN products p ON p.id = x.product_id ORDER BY name, barcode`).all() as CounterBarcode[]
}
