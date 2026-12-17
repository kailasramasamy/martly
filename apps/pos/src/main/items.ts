import { MAX_ITEMS, PRICES, type CategoryCount, type Item, type ItemQuery, type ItemResults, type ItemSales } from "../shared/items"
import { secondId } from "../shared/mrp"
import type { Db } from "./db"
import { toProduct, type ProductRow } from "./products"
import { escapeLike, searchTerms } from "./search"

interface ItemRow extends ProductRow {
  extra_barcodes: string | null
  category: string
  subcategory: string
  brand: string | null
  food: string | null
  stocked: number
}

const toItem = (r: ItemRow): Item => ({
  ...toProduct(r), extraBarcodes: r.extra_barcodes?.split(" ") ?? [], category: r.category, subcategory: r.subcategory, brand: r.brand, food: r.food, stocked: r.stocked === 1 || r.kg_price_paise !== null,
})

const FOOD_SQL = { any: "1", veg: "food IN ('VEG', 'VEGAN')", nonveg: "food IN ('NON_VEG', 'EGG')" }

const PRICE = "COALESCE(kg_price_paise, price_paise)"
/** An item with its extra barcodes, as one text */
const WITH_EXTRA = "*, (SELECT group_concat(barcode, ' ') FROM extra_barcodes x WHERE x.product_id = products.id) AS extra_barcodes"

type Params = Record<string, string | number>

/** Every word in the name, Tamil name or brand; a number on its own also finds the end of a barcode. */
function textSql(text: string, params: Params): string {
  const terms = searchTerms(text)
  if (terms.length === 0) return "1"
  const words = terms.map((term, i) => {
    params[`t${i}`] = `%${escapeLike(term)}%`
    return `(name LIKE @t${i} ESCAPE '\\' OR name_ta LIKE @t${i} ESCAPE '\\' OR brand LIKE @t${i} ESCAPE '\\')`
  }).join(" AND ")
  if (terms.length > 1 || !/^\d+$/.test(terms[0])) return words
  params.ending = `%${terms[0]}`
  return `(${words} OR barcode LIKE @ending OR id IN (SELECT product_id FROM extra_barcodes WHERE barcode LIKE @ending))`
}

function baseSql(query: ItemQuery, params: Params): string {
  const { from, to } = PRICES[query.price]
  params.from = from * 100
  const under = to === Infinity ? "1" : `${PRICE} < @to`
  if (to !== Infinity) params.to = to * 100
  return ["unlisted_code IS NULL", "second_of IS NULL", textSql(query.text, params), FOOD_SQL[query.food], query.stockedOnly ? "(stocked = 1 OR kg_price_paise IS NOT NULL)" : "1", `${PRICE} >= @from`, under].join(" AND ")
}

/** One item with its category and brand, as the explorer shows it */
export function getItem(db: Db, id: string): Item | null {
  const row = db.prepare(`SELECT ${WITH_EXTRA} FROM products WHERE id = ?`).get(id) as ItemRow | undefined
  return row ? toItem(row) : null
}

/** The item explorer's list, with the categories and brands still to choose from. */
export function exploreItems(db: Db, query: ItemQuery): ItemResults {
  const params: Params = {}
  const base = baseSql(query, params)
  // each list ignores its own filter, so the other choices stay visible
  const inCategory = [query.category === null ? "1" : "category = @category", query.subcategory === null ? "1" : "subcategory = @subcategory"].join(" AND ")
  const ofBrand = query.brand === null ? "1" : "brand = @brand"
  const all = { ...params, category: query.category, subcategory: query.subcategory, brand: query.brand }
  // a whole barcode shows its item whatever the filters say; a scan never falls back to a similar one
  const exact = db.prepare(`SELECT ${WITH_EXTRA} FROM products WHERE barcode = @code OR id = (SELECT product_id FROM extra_barcodes WHERE barcode = @code)`).get({ code: query.text.trim() }) as ItemRow | undefined
  const where = `${base} AND ${inCategory} AND ${ofBrand}`
  const rows = exact ? [exact] : query.scanned ? [] : db.prepare(`SELECT ${WITH_EXTRA} FROM products WHERE ${where} ORDER BY name LIMIT ${MAX_ITEMS}`).all(all) as ItemRow[]
  const { n } = db.prepare(`SELECT COUNT(*) AS n FROM products WHERE ${where}`).get(all) as { n: number }
  const groups = db.prepare(`SELECT category, subcategory, COUNT(*) AS count FROM products WHERE ${base} AND ${ofBrand}
    GROUP BY category, subcategory ORDER BY category, subcategory`).all(all) as GroupCount[]
  const brands = db.prepare(`SELECT brand AS name, COUNT(*) AS count FROM products WHERE ${base} AND ${inCategory} AND brand IS NOT NULL
    GROUP BY brand ORDER BY brand COLLATE NOCASE`).all(all) as { name: string; count: number }[]
  return { items: rows.map(toItem), total: exact ? 1 : query.scanned ? 0 : n, categories: nest(groups), brands }
}

interface GroupCount {
  category: string
  subcategory: string
  count: number
}

function nest(groups: GroupCount[]): CategoryCount[] {
  const categories = new Map<string, CategoryCount>()
  for (const { category, subcategory, count } of groups) {
    const found = categories.get(category) ?? { name: category, count: 0, subcategories: [] }
    found.count += count
    found.subcategories.push({ name: subcategory, count })
    categories.set(category, found)
  }
  return [...categories.values()]
}

/** Pieces (or grams, as it is sold now) of an item sold on this counter, less those returned or on cancelled bills. */
export function itemSales(db: Db, productId: string, now = new Date()): ItemSales {
  const since = (daysAgo: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo).toISOString()
  return db.prepare(
    `SELECT COALESCE(SUM(qty), 0) AS week, COALESCE(SUM(CASE WHEN created_at >= @today THEN qty END), 0) AS today FROM (
       SELECT s.created_at, l.qty - (SELECT COALESCE(SUM(rl.qty), 0) FROM refund_lines rl JOIN refunds r ON r.id = rl.refund_id
         WHERE r.sale_id = l.sale_id AND rl.line_no = l.line_no AND r.id NOT IN (SELECT refund_id FROM refund_undos)) AS qty
       FROM sale_lines l JOIN sales s ON s.id = l.sale_id 
       WHERE l.product_id IN (@productId, @secondId) AND s.created_at >= @week AND l.by_weight = (SELECT kg_price_paise IS NOT NULL FROM products WHERE id = @productId))`,
  ).get({ productId, secondId: secondId(productId), today: since(0), week: since(6) }) as ItemSales
}
