import { priceProblem } from "../shared/mrp"
import type { Product } from "../shared/types"
import type { Db } from "./db"
import { findByIds, PriceError, refuseOnBill } from "./products"

export interface NewPrice {
  pricePaise: number
  /** Null: the item has no MRP */
  mrpPaise: number | null
}

export interface CounterPrice {
  id: string
  name: string
  pricePaise: number
  mrpPaise: number | null
}

/** A manager changes an item's price and MRP until Martly sync comes; who did it, when and what it was are kept. */
export function setPrice(db: Db, productId: string, price: NewPrice, staffId: string, now = new Date()): Product {
  const product = findByIds(db, [productId]).get(productId)
  const unlisted = db.prepare("SELECT 1 FROM products WHERE id = ? AND (unlisted_code IS NOT NULL OR second_of IS NOT NULL)").get(productId)
  if (!product || unlisted) throw new PriceError("Item not found")
  const problem = priceProblem(product, price)
  if (problem) throw new PriceError(problem)
  refuseOnBill(db, productId)
  return db.transaction(() => {
    db.prepare(`INSERT INTO price_changes (product_id, staff_id, old_price_paise, new_price_paise, old_mrp_paise, new_mrp_paise, changed_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)`).run(productId, staffId, product.pricePaise, price.pricePaise, product.mrpPaise, price.mrpPaise, now.toISOString())
    db.prepare("UPDATE products SET price_paise = ?, mrp_paise = ?, price_set_here = 1 WHERE id = ?").run(price.pricePaise, price.mrpPaise, productId)
    return findByIds(db, [productId]).get(productId) as Product
  })()
}

/** Items whose price was set on this counter, as they are now */
export function counterPrices(db: Db): CounterPrice[] {
  return db.prepare("SELECT id, name, price_paise AS pricePaise, mrp_paise AS mrpPaise FROM products WHERE price_set_here = 1 ORDER BY name").all() as CounterPrice[]
}
