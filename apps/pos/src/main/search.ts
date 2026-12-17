import type { Product } from "../shared/types"
import type { Db } from "./db"
import { toProduct, type ProductRow } from "./products"

const MAX_TERMS = 5
export const escapeLike = (term: string) => term.replace(/[\\%_]/g, (ch) => `\\${ch}`)

export const searchTerms = (text: string): string[] => text.trim().split(/\s+/).filter(Boolean).slice(0, MAX_TERMS)

/**
 * Counter search for when there's no barcode to scan: every word must appear in the English or
 * Tamil name, and a single number also matches the end of a barcode (cashiers type the last digits
 * of a torn label). Best matches first: exact barcode, barcode ending, a word starting with the text ("rice" before "licorice"), items the shop stocks.
 * A LIKE scan over one store's catalogue (~10k rows) takes a few milliseconds.
 */
export function searchProducts(db: Db, query: string, limit = 8): Product[] {
  const terms = searchTerms(query)
  if (terms.length === 0) return []
  const params: Record<string, string | number> = { first: escapeLike(terms[0]), whole: query.trim(), limit }
  const nameClauses = terms.map((term, i) => {
    params[`t${i}`] = `%${escapeLike(term)}%`
    return `(name LIKE @t${i} ESCAPE '\\' OR name_ta LIKE @t${i} ESCAPE '\\')`
  })
  // the end of a barcode, from a torn label: the main one or one added on the counter
  const barcodeClause = terms.length === 1 && /^\d+$/.test(terms[0])
    ? `OR barcode LIKE '%' || @first ESCAPE '\\' OR id IN (SELECT product_id FROM extra_barcodes WHERE barcode LIKE '%' || @first ESCAPE '\\')`
    : ""
  const rows = db
    .prepare(
      `SELECT * FROM products
       WHERE unlisted_code IS NULL AND second_of IS NULL AND ((${nameClauses.join(" AND ")}) ${barcodeClause})
       ORDER BY CASE
         WHEN barcode = @whole THEN 0
         WHEN barcode LIKE '%' || @first ESCAPE '\\' THEN 1
         ELSE 2 END, 
         (' ' || name || ' ' || COALESCE(name_ta, '')) NOT LIKE '% ' || @first || '%' ESCAPE '\\', (stocked OR kg_price_paise IS NOT NULL) DESC, name NOT LIKE @first || '%' ESCAPE '\\', name
       LIMIT @limit`,
    )
    .all(params) as ProductRow[]
  return rows.map(toProduct)
}
