import { itemId, secondId, secondPack, secondPriceProblem, type SecondPrice } from "../shared/mrp"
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
  /** Set when it is sold by weight */
  kg_price_paise: number | null
  mrp_paise: number | null
  second_mrp_paise: number | null
  second_price_paise: number | null
}

export const toProduct = (r: ProductRow): Product => ({
  id: r.id,
  barcode: r.barcode ?? r.unlisted_code,
  name: r.name,
  nameTa: r.name_ta,
  hsn: r.hsn,
  gstRate: r.gst_rate,
  pricePaise: r.kg_price_paise ?? r.price_paise,
  byWeight: r.kg_price_paise !== null,
  mrpPaise: r.kg_price_paise === null ? r.mrp_paise : null,
  second: secondPrice(r),
})

function secondPrice({ kg_price_paise, second_mrp_paise: mrpPaise, second_price_paise: pricePaise }: ProductRow): SecondPrice | null {
  return kg_price_paise === null && mrpPaise !== null && pricePaise !== null ? { mrpPaise, pricePaise } : null
}

export function findByBarcode(db: Db, barcode: string): Product | null {
  // the main barcode, or one more added on the counter
  const row = db.prepare("SELECT * FROM products WHERE barcode = @code OR id = (SELECT product_id FROM extra_barcodes WHERE barcode = @code)").get({ code: barcode }) as ProductRow | undefined
  return row ? toProduct(row) : null
}

/** Products to try the scanner simulator with: the samples first, as they were loaded first. */
export function listProducts(db: Db, limit = 60): Product[] {
  const rows = db.prepare("SELECT * FROM products WHERE barcode IS NOT NULL ORDER BY rowid LIMIT ?").all(limit) as ProductRow[]
  return rows.map(toProduct)
}

/** Those that are sold now; packs with a second MRP only while the item has one. */
export function findByIds(db: Db, ids: string[]): Map<string, Product> {
  const rows = db
    .prepare(`SELECT * FROM products WHERE id IN (${ids.map(() => "?").join(",")})`)
    .all(...ids.map(itemId)) as ProductRow[]
  const packs = rows.map(toProduct).flatMap((product) => [product, secondPack(product)]).filter((p) => p !== null)
  return new Map(packs.filter((p) => ids.includes(p.id)).map((p) => [p.id, p]))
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
  const row = db.prepare("SELECT listing_id FROM products WHERE id = ?").get(itemId(productId)) as { listing_id: string | null } | undefined
  return row?.listing_id ?? null
}

export class PriceError extends Error {}

/** A change to a price must not reach a bill the cashier has already read out. */
export function refuseOnBill(db: Db, productId: string): void {
  const onBill = db.prepare("SELECT 1 FROM open_bills b, json_each(b.lines) j WHERE b.id = 'current' AND json_extract(j.value, '$.productId') = ?").get(productId)
  if (onBill) throw new PriceError("It's on the bill now: take it off first")
}

/** Sells an item by weight, or by the piece again (null). Not while it's on the bill: its quantity would mean something else. */
export function setKgPrice(db: Db, productId: string, pricePaise: number | null): Product {
  if (pricePaise !== null && (!Number.isSafeInteger(pricePaise) || pricePaise <= 0)) throw new PriceError("Enter the price of one kilo")
  refuseOnBill(db, productId)
  if (findByIds(db, [productId]).get(productId)?.second) throw new PriceError("It has two MRPs: take the second one away first (F4)")
  const { changes } = db.prepare("UPDATE products SET kg_price_paise = ? WHERE id = ? AND unlisted_code IS NULL").run(pricePaise, productId)
  if (changes === 0) throw new PriceError("Item not found")
  return findByIds(db, [productId]).get(productId) as Product
}

/**
 * Gives an item a second MRP and price for packs of older or newer stock, or takes it away (null).
 * Bills that have it keep it: they refer to a row of its own.
 */
export function setSecondPrice(db: Db, productId: string, second: SecondPrice | null): Product {
  const product = findByIds(db, [productId]).get(productId)
  if (!product || productId !== itemId(productId)) throw new PriceError("Item not found")
  const problem = second && secondPriceProblem(product, second)
  if (problem) throw new PriceError(problem)
  refuseOnBill(db, secondId(productId))
  return db.transaction(() => {
    db.prepare("UPDATE products SET second_mrp_paise = ?, second_price_paise = ? WHERE id = ?").run(second?.mrpPaise ?? null, second?.pricePaise ?? null, productId)
    db.prepare("INSERT OR IGNORE INTO products (id, name, hsn, price_paise, stocked, second_of) VALUES (?, ?, '', 0, 0, ?)").run(secondId(productId), product.name, productId)
    return findByIds(db, [productId]).get(productId) as Product
  })()
}
