import { barcodeProblem } from "../shared/barcodes"
import type { Product } from "../shared/types"
import type { Db } from "./db"
import { findByIds, PriceError, refuseOnBill } from "./products"

export interface CounterBarcode {
  id: string
  name: string
  barcode: string
}

/** A manager gives an item the barcode on its pack, or replaces a wrong one. Who did it, when and what it was are kept. */
export function setBarcode(db: Db, productId: string, barcode: string, staffId: string, now = new Date()): Product {
  const code = barcode.trim()
  const product = findByIds(db, [productId]).get(productId)
  const unlisted = db.prepare("SELECT 1 FROM products WHERE id = ? AND (unlisted_code IS NOT NULL OR second_of IS NOT NULL)").get(productId)
  if (!product || unlisted) throw new PriceError("Item not found")
  const problem = barcodeProblem(code)
  if (problem) throw new PriceError(problem)
  if (product.barcode === code) throw new PriceError("That's already its barcode")
  const other = db.prepare("SELECT name FROM products WHERE barcode = ?").get(code) as { name: string } | undefined
  if (other) throw new PriceError(`That barcode is on ${other.name}`)
  refuseOnBill(db, productId)
  return db.transaction(() => {
    db.prepare("INSERT INTO barcode_changes (product_id, staff_id, old_barcode, new_barcode, changed_at) VALUES (?, ?, ?, ?, ?)")
      .run(productId, staffId, product.barcode, code, now.toISOString())
    db.prepare("UPDATE products SET barcode = ?, barcode_set_here = 1 WHERE id = ?").run(code, productId)
    return findByIds(db, [productId]).get(productId) as Product
  })()
}

/** Items whose barcode was set on this counter, as they are now */
export function counterBarcodes(db: Db): CounterBarcode[] {
  return db.prepare("SELECT id, name, barcode FROM products WHERE barcode_set_here = 1 ORDER BY name").all() as CounterBarcode[]
}
