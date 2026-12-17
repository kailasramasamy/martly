import { randomUUID } from "node:crypto"
import type { Product } from "../shared/types"
import { DEFAULT_NAME, MAX_NAME, unlistedId, unlistedProblem, type UnlistedInput, type UnlistedItem } from "../shared/unlisted"
import type { Db } from "./db"
import { findByIds } from "./products"

export class UnlistedError extends Error {}

/** The typed name when there is one among rows of the same barcode; needs DEFAULT_NAME as @noName */
export const TYPED_NAME = "COALESCE(MAX(NULLIF(p.name, @noName)), @noName)"

/**
 * Saves an item the list doesn't have as a product of its own, so it is billed, returned and reported like any other.
 * Scans and searches never find it: its price was typed for one bill, and is typed again for the next.
 */
export function addUnlisted(db: Db, input: UnlistedInput, staffId: string, approvedBy: string | null): Product {
  const problem = unlistedProblem(input)
  if (problem) throw new UnlistedError(problem)
  const id = unlistedId(randomUUID())
  db.prepare("INSERT INTO products (id, unlisted_code, name, hsn, gst_rate, price_paise, stocked, entered_by, approved_by) VALUES (?, ?, ?, '', ?, ?, 0, ?, ?)")
    .run(id, input.barcode.trim(), input.name.trim().slice(0, MAX_NAME) || DEFAULT_NAME, input.gstRate, input.pricePaise, staffId, approvedBy)
  return findByIds(db, [id]).get(id) as Product
}

/** Those that were sold and still aren't in the list, most sold first. */
export function listUnlisted(db: Db): UnlistedItem[] {
  return db.prepare(
    `SELECT p.unlisted_code AS barcode, ${TYPED_NAME} AS name, MIN(l.price_paise) AS lowPaise, MAX(l.price_paise) AS highPaise, MAX(s.created_at) AS lastSoldAt,
       SUM(l.qty - (SELECT COALESCE(SUM(rl.qty), 0) FROM refund_lines rl JOIN refunds r ON r.id = rl.refund_id
         WHERE r.sale_id = l.sale_id AND rl.line_no = l.line_no AND r.id NOT IN (SELECT refund_id FROM refund_undos))) AS qty
     FROM products p JOIN sale_lines l ON l.product_id = p.id JOIN sales s ON s.id = l.sale_id
     WHERE p.unlisted_code IS NOT NULL AND NOT EXISTS (SELECT 1 FROM products listed WHERE listed.barcode = p.unlisted_code)
       AND NOT EXISTS (SELECT 1 FROM extra_barcodes x WHERE x.barcode = p.unlisted_code)
     GROUP BY p.unlisted_code ORDER BY qty DESC, lastSoldAt DESC`,
  ).all({ noName: DEFAULT_NAME }) as UnlistedItem[]
}
