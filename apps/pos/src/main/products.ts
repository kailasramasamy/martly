import type { Product } from "../shared/types"
import type { Db } from "./db"
import { IMAGE_CDN, SAMPLE_PRODUCTS } from "./samples"

export interface ProductRow {
  id: string
  barcode: string | null
  name: string
  name_ta: string | null
  hsn: string
  gst_rate: number | null
  price_paise: number
  /** What was scanned, for an item that isn't in the list */
  unlisted_code: string | null
}

export const toProduct = (r: ProductRow): Product => ({
  id: r.id,
  barcode: r.barcode ?? r.unlisted_code,
  name: r.name,
  nameTa: r.name_ta,
  hsn: r.hsn,
  gstRate: r.gst_rate,
  pricePaise: r.price_paise,
})

export function findByBarcode(db: Db, barcode: string): Product | null {
  const row = db.prepare("SELECT * FROM products WHERE barcode = ?").get(barcode) as ProductRow | undefined
  return row ? toProduct(row) : null
}

/** Products to try the scanner simulator with: the samples first, as they were loaded first. */
export function listProducts(db: Db, limit = 60): Product[] {
  const rows = db.prepare("SELECT * FROM products WHERE barcode IS NOT NULL ORDER BY rowid LIMIT ?").all(limit) as ProductRow[]
  return rows.map(toProduct)
}

export function findByIds(db: Db, ids: string[]): Map<string, Product> {
  const rows = db
    .prepare(`SELECT * FROM products WHERE id IN (${ids.map(() => "?").join(",")})`)
    .all(...ids) as ProductRow[]
  return new Map(rows.map((r) => [r.id, toProduct(r)]))
}

/** Loads the development catalogue into an empty database; real products will sync down from Martly. */
export function seedSampleProducts(db: Db): void {
  const count = (db.prepare("SELECT COUNT(*) AS n FROM products").get() as { n: number }).n
  if (count > 0) return
  const insert = db.prepare(
    `INSERT INTO products (id, barcode, name, name_ta, hsn, gst_rate, price_paise, image_url)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  )
  db.transaction(() => {
    for (const [barcode, name, nameTa, hsn, gst, price, image] of SAMPLE_PRODUCTS) {
      insert.run(`sample-${barcode}`, barcode, name, nameTa, hsn, gst, price, image && IMAGE_CDN + image)
    }
  })()
}

/** Martly's id for a product, which isn't always the counter's own; null for a sample. Sync events carry it. */
export function listingOf(db: Db, productId: string): string | null {
  const row = db.prepare("SELECT listing_id FROM products WHERE id = ?").get(productId) as { listing_id: string | null } | undefined
  return row?.listing_id ?? null
}
