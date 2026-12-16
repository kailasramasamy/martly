import { randomUUID } from "node:crypto"
import type { CatalogueItem } from "../shared/items"
import type { Db } from "./db"

const isSample = (id: string) => id.startsWith("sample-")

/**
 * Which row an item belongs to: the one that follows its listing, or the one its barcode has when that listing is
 * gone from the list (a sample product, or an item listed again under a new id). Bills refer to that row, so it keeps its id.
 * taken: rows already given to an item in this load.
 */
function targetId(db: Db, item: CatalogueItem, listed: Set<string>, taken: Set<string>): string {
  const find = (column: "id" | "listing_id" | "barcode", value: string) =>
    db.prepare(`SELECT id, listing_id AS listing FROM products WHERE ${column} = ?`).get(value) as { id: string; listing: string | null } | undefined
  const isFree = (row: { id: string; listing: string | null }) => !taken.has(row.id) && (row.listing === null || !listed.has(row.listing))
  const own = find("listing_id", item.id)
  if (own) return own.id
  const sameCode = item.barcode ? find("barcode", item.barcode) : undefined
  if (sameCode && isFree(sameCode)) return sameCode.id
  // an old listing that came back after its row moved on to a newer one
  const sameId = find("id", item.id)
  return (sameId && !isFree(sameId)) || taken.has(item.id) ? randomUUID() : item.id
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
    `INSERT INTO products (id, barcode, name, name_ta, hsn, gst_rate, price_paise, image_url, category, subcategory, brand, food, stocked, listing_id)
     VALUES (@id, @barcode, @name, @nameTa, @hsn, @gstRate, @pricePaise, @imageUrl, @category, @subcategory, @brand, @food, @stocked, @listingId)
     ON CONFLICT(id) DO UPDATE SET barcode = excluded.barcode, name = excluded.name, name_ta = excluded.name_ta, hsn = excluded.hsn,
       gst_rate = excluded.gst_rate, price_paise = excluded.price_paise, image_url = excluded.image_url, category = excluded.category,
       subcategory = excluded.subcategory, brand = excluded.brand, food = excluded.food, stocked = excluded.stocked, listing_id = excluded.listing_id`,
  )
  const listed = new Set(items.map((i) => i.id))
  const seen = new Set<string>()
  const taken = new Set<string>()
  const repeated: string[] = []
  return db.transaction(() => {
    const rows = items.map((item) => {
      const barcode = item.barcode && !seen.has(item.barcode) ? item.barcode : null
      if (barcode) seen.add(barcode)
      else if (item.barcode) repeated.push(item.barcode)
      const id = targetId(db, { ...item, barcode }, listed, taken)
      taken.add(id)
      const groups = { category: item.category ?? "Uncategorised", subcategory: item.subcategory ?? "Other" }
      return { ...item, ...groups, listingId: item.id, barcode, hsn: item.hsn ?? "", stocked: item.stocked ? 1 : 0, id }
    })
    const [samples, real] = [rows.filter((r) => isSample(r.id)), rows.filter((r) => !isSample(r.id))]
    samples.forEach((row) => classify.run(row))
    // barcodes are freed first: they may have been swapped between items, or moved to another one
    real.forEach((row) => freeBarcode.run(row.id, row.barcode))
    real.forEach((row) => upsert.run(row))
    return repeated
  })()
}
