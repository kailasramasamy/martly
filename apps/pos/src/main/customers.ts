import type { CustomerSummary } from "../shared/customers"
import type { Db } from "./db"
import { InvalidSaleError } from "./sales"

const LIMIT = 100

/** Digits match anywhere in the number, so the last 4 work; anything else is part of a name. Empty: the latest customers. */
export function listCustomers(db: Db, search: string): CustomerSummary[] {
  const text = search.trim().replace(/[\s-]/g, "")
  const digits = /^\+?\d+$/.test(text) ? text.replace(/^(\+91|0)(?=\d{10}$)/, "") : null
  const [where, param] = text === "" ? ["1", []] : digits ? ["c.phone LIKE ?", [`%${digits}%`]] : ["c.name LIKE ? ESCAPE '\\'", [`%${search.trim().replace(/[\\%_]/g, "\\$&")}%`]]
  return db.prepare(
    `SELECT c.phone, c.name, c.updated_at AS lastAt,
       (SELECT COALESCE(SUM(points), 0) FROM points_entries WHERE phone = c.phone) AS points,
       COUNT(s.id) AS bills, COALESCE(SUM(s.payable_paise), 0) AS spentPaise
     FROM customers c LEFT JOIN sales s ON s.customer_phone = c.phone
       AND NOT EXISTS (SELECT 1 FROM refunds WHERE sale_id = s.id AND kind = 'cancel')
     WHERE ${where} GROUP BY c.phone ORDER BY c.updated_at DESC LIMIT ${LIMIT}`,
  ).all(...param) as CustomerSummary[]
}

/** A manager fixes a misspelt name; bills already made keep the name printed on them */
export function renameCustomer(db: Db, phone: string, name: string): void {
  const clean = name.trim()
  if (clean.length > 60) throw new InvalidSaleError("The name is too long")
  const { changes } = db.prepare("UPDATE customers SET name = ? WHERE phone = ?").run(clean, phone)
  if (changes === 0) throw new InvalidSaleError("No such customer")
}
