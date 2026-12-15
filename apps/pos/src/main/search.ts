import type { Product } from "../shared/types"
import type { Db } from "./db"
import { toProduct, type ProductRow } from "./products"

const MAX_TERMS = 5
const escapeLike = (term: string) => term.replace(/[\\%_]/g, (ch) => `\\${ch}`)

/**
 * Counter search for when there's no barcode to scan: every word must appear in the English or
 * Tamil name, and a single number also matches the end of a barcode (cashiers type the last digits
 * of a torn label). Best matches first: exact barcode, barcode ending, name starting with the text.
 * A LIKE scan over one store's catalogue (~10k rows) takes a few milliseconds.
 */
export function searchProducts(db: Db, query: string, limit = 8): Product[] {
  const terms = query.trim().split(/\s+/).filter(Boolean).slice(0, MAX_TERMS)
  if (terms.length === 0) return []
  const params: Record<string, string | number> = { first: escapeLike(terms[0]), whole: query.trim(), limit }
  const nameClauses = terms.map((term, i) => {
    params[`t${i}`] = `%${escapeLike(term)}%`
    return `(name LIKE @t${i} ESCAPE '\\' OR name_ta LIKE @t${i} ESCAPE '\\')`
  })
  const barcodeClause = terms.length === 1 && /^\d+$/.test(terms[0]) ? `OR barcode LIKE '%' || @first ESCAPE '\\'` : ""
  const rows = db
    .prepare(
      `SELECT * FROM products
       WHERE (${nameClauses.join(" AND ")}) ${barcodeClause}
       ORDER BY CASE
         WHEN barcode = @whole THEN 0
         WHEN barcode LIKE '%' || @first ESCAPE '\\' THEN 1
         WHEN name LIKE @first || '%' ESCAPE '\\' THEN 2
         ELSE 3 END, name
       LIMIT @limit`,
    )
    .all(params) as ProductRow[]
  return rows.map(toProduct)
}
