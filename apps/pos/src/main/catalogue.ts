import { randomUUID } from "node:crypto"
import type { CatalogueItem } from "../shared/items"
import type { Db } from "./db"

const isSample = (id: string) => id.startsWith("sample-")

/**
 * Which row each item belongs to: the one that follows its listing, or the one its barcode has when that listing is
 * gone from the list (a sample product, or an item listed again under a new id). Bills refer to that row, so it keeps its id.
 * All items try one way before any tries the next, so the order of the list doesn't matter.
 */
function assignRows(db: Db, items: { id: string; barcode: string | null }[]): Map<string, string> {
  const listed = new Set(items.map((i) => i.id))
  const rows = new Map<string, string>()
  const taken = new Set<string>()
  const find = (column: "id" | "listing_id" | "barcode", value: string | null) =>
    db.prepare(`SELECT id, listing_id AS listing FROM products WHERE ${column} = ?`).get(value) as { id: string; listing: string | null } | undefined
  const isFree = (row: { id: string; listing: string | null }) => !taken.has(row.id) && (row.listing === null || !listed.has(row.listing))
  const give = (itemId: string, rowId: string) => {
    rows.set(itemId, rowId)
    taken.add(rowId)
  }
  for (const { id } of items) {
    const own = find("listing_id", id)
    if (own) give(id, own.id)
  }
  for (const { id, barcode } of items) {
    const sameCode = rows.has(id) ? undefined : find("barcode", barcode)
    if (sameCode && isFree(sameCode)) give(id, sameCode.id)
  }
  for (const { id } of items) {
    if (rows.has(id)) continue
    // an old listing that came back after its row moved on to a newer one
    const sameId = find("id", id)
    give(id, (sameId && !isFree(sameId)) || taken.has(id) ? randomUUID() : id)
  }
  return rows
}

/** An item whose main barcode went to another item in Martly, but that has more from the counter: the oldest is the main one now */
function promoteExtras(db: Db): void {
  const orphans = db.prepare("SELECT DISTINCT product_id FROM extra_barcodes x JOIN products p ON p.id = x.product_id WHERE p.barcode IS NULL").pluck().all() as string[]
  for (const id of orphans) {
    const next = db.prepare("SELECT barcode FROM extra_barcodes WHERE product_id = ? ORDER BY added_at LIMIT 1").pluck().get(id) as string
    db.prepare("DELETE FROM extra_barcodes WHERE barcode = ?").run(next)
    db.prepare("UPDATE products SET barcode = ?, barcode_set_here = 1 WHERE id = ?").run(next, id)
  }
}

/**
 * Loads the shop's catalogue: new items are added, known ones updated, and items that aren't in the list
 * stay (bills refer to them). Samples keep their own price and tax and only get a category and brand.
 * Returns the barcodes that were on more than one item; only the first of them keeps it.
 */
export function loadCatalogue(db: Db, items: CatalogueItem[]): string[] {
  const classify = db.prepare("UPDATE products SET category = @category, subcategory = @subcategory, brand = @brand, food = @food WHERE id = @id")
  // a barcode set on the counter stays on its own row unless another item now has it in Martly
  const freeBarcode = db.prepare("UPDATE products SET barcode = NULL, barcode_set_here = 0 WHERE (id = ? AND barcode_set_here = 0) OR barcode = ?")
  const upsert = db.prepare(
    `INSERT INTO products (id, barcode, name, name_ta, hsn, gst_rate, price_paise, mrp_paise, image_url, category, subcategory, brand, food, stocked, listing_id)
     VALUES (@id, @barcode, @name, @nameTa, @hsn, @gstRate, @pricePaise, @mrpPaise, @imageUrl, @category, @subcategory, @brand, @food, @stocked, @listingId)
     ON CONFLICT(id) DO UPDATE SET barcode = COALESCE(excluded.barcode, products.barcode), barcode_set_here = products.barcode_set_here AND excluded.barcode IS NULL, name = excluded.name, name_ta = excluded.name_ta, hsn = excluded.hsn,
       gst_rate = excluded.gst_rate, price_paise = excluded.price_paise, mrp_paise = excluded.mrp_paise, price_set_here = 0, image_url = excluded.image_url, category = excluded.category,
       subcategory = excluded.subcategory, brand = excluded.brand, food = excluded.food, stocked = excluded.stocked, listing_id = excluded.listing_id`,
  )
  // a barcode Martly gives an item now is that item's, also when the counter had added it to another one
  const freeExtra = db.prepare("DELETE FROM extra_barcodes WHERE barcode = ?")
  // Martly now has a barcode for an item that got one on the counter: both packs keep scanning, Martly's as the main one
  const keepAsExtra = db.prepare(`INSERT OR IGNORE INTO extra_barcodes (barcode, product_id, added_at)
    SELECT barcode, id, @at FROM products WHERE id = @id AND barcode_set_here = 1 AND barcode IS NOT NULL AND @barcode IS NOT NULL AND barcode != @barcode`)
  const seen = new Set<string>()
  const repeated: string[] = []
  const coded = items.map((item) => {
    const barcode = item.barcode && !seen.has(item.barcode) ? item.barcode : null
    if (barcode) seen.add(barcode)
    else if (item.barcode) repeated.push(item.barcode)
    return { ...item, barcode }
  })
  return db.transaction(() => {
    const ids = assignRows(db, coded)
    const rows = coded.map((item) => {
      const groups = { category: item.category ?? "Uncategorised", subcategory: item.subcategory ?? "Other" }
      return { ...item, ...groups, listingId: item.id, hsn: item.hsn ?? "", mrpPaise: item.mrpPaise || null, stocked: item.stocked ? 1 : 0, id: ids.get(item.id) ?? item.id }
    })
    const [samples, real] = [rows.filter((r) => isSample(r.id)), rows.filter((r) => !isSample(r.id))]
    samples.forEach((row) => classify.run(row))
    // barcodes are freed first: they may have been swapped between items, or moved to another one
    real.forEach((row) => freeExtra.run(row.barcode))
    real.forEach((row) => freeBarcode.run(row.id, row.barcode))
    promoteExtras(db)
    const at = new Date().toISOString()
    real.forEach((row) => keepAsExtra.run({ id: row.id, barcode: row.barcode, at }))
    real.forEach((row) => upsert.run(row))
    return repeated
  })()
}
