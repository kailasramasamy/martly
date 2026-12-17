import { formatRupees } from "../shared/billing"
import { ITEM_CHECKS, type CheckedItem, type CheckedItems, type ItemCheck } from "../shared/itemChecks"
import type { Db } from "./db"

const SHOWN = 500
const LISTED = "p.unlisted_code IS NULL AND p.second_of IS NULL"
/** Only what the shop sells */
const SOLD = `${LISTED} AND (p.stocked = 1 OR p.kg_price_paise IS NOT NULL)`
const WHERE: Record<ItemCheck, string> = {
  changed: `${LISTED} AND p.price_set_here = 1`,
  coded: `${LISTED} AND (p.barcode_set_here = 1 OR EXISTS (SELECT 1 FROM extra_barcodes x WHERE x.product_id = p.id))`,
  barcode: `${SOLD} AND p.barcode IS NULL`,
  tax: `${SOLD} AND p.gst_rate IS NULL`,
  photo: `${SOLD} AND p.image_url IS NULL`,
}

/** How many items each list has, for the menu */
export function itemCheckCounts(db: Db): Record<ItemCheck, number> {
  const sums = Object.entries(WHERE).map(([check, where]) => `SUM(CASE WHEN ${where} THEN 1 ELSE 0 END) AS ${check}`).join(", ")
  const row = db.prepare(`SELECT ${sums} FROM products p`).get() as Record<ItemCheck, number | null>
  return Object.fromEntries(Object.keys(ITEM_CHECKS).map((check) => [check, row[check as ItemCheck] ?? 0])) as Record<ItemCheck, number>
}

interface Row {
  id: string
  name: string
  barcode: string | null
  price_paise: number
  mrp_paise: number | null
  extra: string | null
  was: string | number | null
  staff_name: string | null
  changed_at: string | null
}

/** Where the list's changes made here are kept, and what an item had before */
const CHANGES: Partial<Record<ItemCheck, { table: string; was: string }>> = {
  changed: { table: "price_changes", was: "old_price_paise" },
  coded: { table: "barcode_changes", was: "old_barcode" },
}

/** Changes come newest first, with the last one's who and when; the others by name */
export function checkItems(db: Db, check: ItemCheck): CheckedItems {
  const changes = CHANGES[check]
  const latest = changes
    ? `c.${changes.was} AS was, s.name AS staff_name, c.changed_at FROM products p
       JOIN ${changes.table} c ON c.id = (SELECT MAX(id) FROM ${changes.table} WHERE product_id = p.id) JOIN staff s ON s.id = c.staff_id`
    : "NULL AS was, NULL AS staff_name, NULL AS changed_at FROM products p"
  const rows = db.prepare(`SELECT p.id, p.name, p.barcode, p.price_paise, p.mrp_paise,
    (SELECT group_concat(barcode, ' ') FROM extra_barcodes x WHERE x.product_id = p.id) AS extra, ${latest}
    WHERE ${WHERE[check]} ORDER BY ${changes ? "c.id DESC" : "p.name COLLATE NOCASE"} LIMIT ${SHOWN}`).all() as Row[]
  return { items: rows.map((r) => toChecked(r, check)), total: itemCheckCounts(db)[check] }
}

function toChecked(r: Row, check: ItemCheck): CheckedItem {
  const was = r.was === null ? null : check === "changed" ? `₹${formatRupees(Number(r.was))}` : String(r.was)
  const change = r.changed_at === null ? null : { was, staffName: r.staff_name ?? "", at: r.changed_at }
  return { id: r.id, name: r.name, barcode: r.barcode, extraBarcodes: r.extra?.split(" ") ?? [], pricePaise: r.price_paise, mrpPaise: r.mrp_paise, change }
}
