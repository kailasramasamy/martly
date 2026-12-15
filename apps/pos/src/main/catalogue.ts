import type { CatalogueItem } from "../shared/items"
import type { Db } from "./db"

const isSample = (id: string) => id.startsWith("sample-")

/**
 * Which row an item belongs to: its own, or the one its barcode has when that listing is gone from the list
 * (a sample product, or an item listed again under a new id). Bills refer to that row, so it keeps its id.
 */
function targetId(db: Db, item: CatalogueItem, listed: Set<string>): string {
  const owner = db.prepare("SELECT id FROM products WHERE barcode = ? AND NOT EXISTS (SELECT 1 FROM products WHERE id = ?)")
  const row = item.barcode ? (owner.get(item.barcode, item.id) as { id: string } | undefined) : undefined
  return row && !listed.has(row.id) ? row.id : item.id
}

/**
 * Loads the shop's catalogue: new items are added, known ones updated, and items that aren't in the list
 * stay (bills refer to them). Samples keep their own price and tax and only get a category and brand.
 * Returns the barcodes that were on more than one item; only the first of them keeps it.
 */
export function loadCatalogue(db: Db, items: CatalogueItem[]): string[] {
  const classify = db.prepare("UPDATE products SET category = @category, subcategory = @subcategory, brand = @brand, food = @food WHERE id = @id")
  const freeBarcode = db.prepare("UPDATE products SET barcode = NULL WHERE id = ? OR barcode = ?")
  const upsert = db.prepare(
    `INSERT INTO products (id, barcode, name, name_ta, hsn, gst_rate, price_paise, image_url, category, subcategory, brand, food, stocked)
     VALUES (@id, @barcode, @name, @nameTa, @hsn, @gstRate, @pricePaise, @imageUrl, @category, @subcategory, @brand, @food, @stocked)
     ON CONFLICT(id) DO UPDATE SET barcode = excluded.barcode, name = excluded.name, name_ta = excluded.name_ta, hsn = excluded.hsn,
       gst_rate = excluded.gst_rate, price_paise = excluded.price_paise, image_url = excluded.image_url, category = excluded.category,
       subcategory = excluded.subcategory, brand = excluded.brand, food = excluded.food, stocked = excluded.stocked`,
  )
  const listed = new Set(items.map((i) => i.id))
  const seen = new Set<string>()
  const repeated: string[] = []
  return db.transaction(() => {
    const rows = items.map((item) => {
      const barcode = item.barcode && !seen.has(item.barcode) ? item.barcode : null
      if (barcode) seen.add(barcode)
      else if (item.barcode) repeated.push(item.barcode)
      const groups = { category: item.category ?? "Uncategorised", subcategory: item.subcategory ?? "Other" }
      return { ...item, ...groups, barcode, hsn: item.hsn ?? "", stocked: item.stocked ? 1 : 0, id: targetId(db, { ...item, barcode }, listed) }
    })
    const [samples, real] = [rows.filter((r) => isSample(r.id)), rows.filter((r) => !isSample(r.id))]
    samples.forEach((row) => classify.run(row))
    // barcodes are freed first: they may have been swapped between items, or moved to another one
    real.forEach((row) => freeBarcode.run(row.id, row.barcode))
    real.forEach((row) => upsert.run(row))
    return repeated
  })()
}
