import { ean13 } from "@martly/shared/barcodes"
import type { Product } from "../shared/types"
import type { Db } from "./db"

export interface ProductRow {
  id: string
  barcode: string
  name: string
  name_ta: string | null
  hsn: string
  gst_rate: number
  price_paise: number
}

export const toProduct = (r: ProductRow): Product => ({
  id: r.id,
  barcode: r.barcode,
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

export function listProducts(db: Db, limit = 200): Product[] {
  const rows = db.prepare("SELECT * FROM products ORDER BY name LIMIT ?").all(limit) as ProductRow[]
  return rows.map(toProduct)
}

export function findByIds(db: Db, ids: string[]): Map<string, Product> {
  const rows = db
    .prepare(`SELECT * FROM products WHERE id IN (${ids.map(() => "?").join(",")})`)
    .all(...ids) as ProductRow[]
  return new Map(rows.map((r) => [r.id, toProduct(r)]))
}

/** Phase 0 sample catalogue; real products will sync down from Martly. Barcodes use the in-store 200 prefix. */
const SAMPLE: [string, string, string, string, number, number][] = [
  ["Toor Dal 1kg", "துவரம் பருப்பு 1கி", "0713", "200000000001", 0, 16500],
  ["Sona Masoori Rice 5kg", "சோனா மசூரி அரிசி 5கி", "1006", "200000000002", 0, 39000],
  ["Sunflower Oil 1L", "சூரியகாந்தி எண்ணெய் 1லி", "1512", "200000000003", 5, 15500],
  ["Sugar 1kg", "சர்க்கரை 1கி", "1701", "200000000004", 5, 4800],
  ["Tea Powder 250g", "டீ தூள் 250கி", "0902", "200000000005", 5, 14000],
  ["Bath Soap 100g", "குளியல் சோப்பு 100கி", "3401", "200000000006", 18, 4200],
  ["Toothpaste 150g", "பற்பசை 150கி", "3306", "200000000007", 18, 11000],
  ["Biscuits 200g", "பிஸ்கட் 200கி", "1905", "200000000008", 18, 3000],
]

export function seedSampleProducts(db: Db): void {
  const count = (db.prepare("SELECT COUNT(*) AS n FROM products").get() as { n: number }).n
  if (count > 0) return
  const insert = db.prepare(
    "INSERT INTO products (id, barcode, name, name_ta, hsn, gst_rate, price_paise) VALUES (?, ?, ?, ?, ?, ?, ?)",
  )
  db.transaction(() => {
    SAMPLE.forEach(([name, nameTa, hsn, digits, gst, price], i) => {
      insert.run(`sample-${i + 1}`, ean13(digits), name, nameTa, hsn, gst, price)
    })
  })()
}
