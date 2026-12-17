import { randomUUID } from "node:crypto"
import { billTotals, financialYearCode, invoiceNumber, lineTotals } from "../shared/billing"
import { applyDiscounts, isDiscount, isOverLimit, offPaise } from "../shared/discounts"
import { customerProblem, mobileOf, type Customer } from "../shared/customers"
import { buyerProblem, cleanGstin, type Buyer } from "../shared/gstin"
import { aboveMrpText, isAboveMrp } from "../shared/mrp"
import { settle, settlementProblem, type Payment } from "../shared/payments"
import { POINT_PAISE, type PointsRules } from "../shared/points"
import { isCounterCode } from "../shared/settings"
import type { Stamp } from "../shared/staff"
import type { CartLine, SaleInput, SavedSale } from "../shared/types"
import type { Db } from "./db"
import { discardCurrentBill } from "./openBills"
import { checkSpend, pointsOnSale } from "./points"
import { findByIds, listingOf } from "./products"

export class InvalidSaleError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "InvalidSaleError"
  }
}

function resolveLines(db: Db, input: SaleInput): CartLine[] {
  if (input.lines.length === 0) throw new InvalidSaleError("Bill has no items")
  const products = findByIds(db, input.lines.map((l) => l.productId))
  return input.lines.map((l) => {
    const product = products.get(l.productId)
    if (!product) throw new InvalidSaleError(`Unknown product ${l.productId}`)
    if (!Number.isInteger(l.qty) || l.qty <= 0) throw new InvalidSaleError(`Bad quantity for ${product.name}`)
    if (product.byWeight !== (l.byWeight ?? false)) throw new InvalidSaleError(`${product.name} is sold ${product.byWeight ? "by weight" : "by the piece"} now: take it off the bill and add it again`)
    if (isAboveMrp(product)) throw new InvalidSaleError(`${product.name} can't be billed: ${aboveMrpText(product)}`)
    if (l.discount !== undefined && !isDiscount(l.discount)) throw new InvalidSaleError(`Bad discount on ${product.name}`)
    return { product, qty: l.qty, ...(l.discount ? { discount: l.discount } : {}) }
  })
}

/** Next number in a series; runs inside the transaction that uses it, so numbers never skip. */
export function nextInSeries(db: Db, series: string): number {
  const row = db
    .prepare(
      `INSERT INTO invoice_series (series, last_no) VALUES (?, 1)
       ON CONFLICT(series) DO UPDATE SET last_no = last_no + 1
       RETURNING last_no`,
    )
    .get(series) as { last_no: number }
  return row.last_no
}

/** Tests and old callers: no points earned, none can be spent */
const NO_POINTS: PointsRules = { on: false, perHundred: 0, minSpend: 0, maxPct: 0 }

/** Who may give a discount over the limit: the manager's id, or an error when the PIN doesn't belong to one */
export interface DiscountRule {
  limitPct: number
  approve: (pin: string) => string
}

/** The lines with their discounts; over the limit, the manager who allowed it */
function discounted(db: Db, input: SaleInput, rule?: DiscountRule): { lines: CartLine[]; approvedBy: string | null } {
  if (input.billDiscount !== undefined && !isDiscount(input.billDiscount)) throw new InvalidSaleError("Bad discount on the bill")
  const lines = applyDiscounts(resolveLines(db, input), input.billDiscount ?? null)
  const over = rule !== undefined && isOverLimit(lines, rule.limitPct)
  return { lines, approvedBy: over ? rule.approve(input.pin ?? "") : null }
}

/** Saves the bill, its lines and a sync event in one transaction, before anything is printed. */
export function saveSale(db: Db, input: SaleInput, counterCode: string, by?: Stamp, rule?: DiscountRule, points: PointsRules = NO_POINTS): SavedSale {
  if (!isCounterCode(counterCode)) throw new InvalidSaleError("This counter has no code yet: set it in Settings (F11)")
  const { lines, approvedBy } = discounted(db, input, rule)
  const buyer = input.buyer ? cleanBuyer(input.buyer) : null
  const customer = input.customer ? cleanCustomer(input.customer) : null
  const totals = billTotals(lines)
  const spent = input.pointsSpent ?? 0
  checkSpend(db, customer?.phone ?? null, spent, totals.payablePaise, points)
  const duePaise = totals.payablePaise - spent * POINT_PAISE
  const problem = settlementProblem(duePaise, input.payments)
  if (problem) throw new InvalidSaleError(problem)
  const tenderedPaise = settle(duePaise, input.payments).paidPaise
  const now = new Date()
  const id = randomUUID()
  const createdAt = now.toISOString()

  return db.transaction(() => {
    const invoiceNo = invoiceNumber(counterCode, now, nextInSeries(db, `${counterCode}/${financialYearCode(now)}`))
    db.prepare(
      `INSERT INTO sales (id, invoice_no, created_at, gross_paise, taxable_paise, cgst_paise, sgst_paise,
         round_off_paise, payable_paise, tendered_paise, staff_id, shift_id, discount_paise, discount_approved_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, invoiceNo, createdAt, totals.grossPaise, totals.taxablePaise, totals.cgstPaise,
      totals.sgstPaise, totals.roundOffPaise, totals.payablePaise, tenderedPaise, by?.staffId ?? null, by?.shiftId ?? null, totals.discountPaise, approvedBy)
    insertLines(db, id, lines)
    if (buyer) keepBuyer(db, id, buyer, createdAt)
    const onBill = customer && keepCustomer(db, id, customer, createdAt)
    const billPoints = onBill && (points.on || spent > 0) ? pointsOnSale(db, id, onBill.phone, spent, totals.payablePaise, points, createdAt) : null
    insertPayments(db, id, input.payments)
    discardCurrentBill(db)
    const payload = { id, invoiceNo, createdAt, totals, lines: lines.map((l) => ({ ...soldLine(l), listingId: listingOf(db, l.product.id) })), payments: input.payments, buyer, customer: onBill, points: billPoints, ...by }
    db.prepare("INSERT INTO outbox (event_id, kind, payload, created_at) VALUES (?, ?, ?, ?)")
      .run(randomUUID(), "sale.created", JSON.stringify(payload), createdAt)
    return { id, invoiceNo, createdAt, totals, points: billPoints }
  })()
}

function cleanBuyer(buyer: Buyer): Buyer {
  const problem = buyerProblem(buyer)
  if (problem) throw new InvalidSaleError(problem)
  return { gstin: cleanGstin(buyer.gstin), name: buyer.name.trim(), address: buyer.address.trim() }
}

/** On the bill as it is now, and remembered for the buyer's next bill */
function keepBuyer(db: Db, saleId: string, { gstin, name, address }: Buyer, at: string): void {
  db.prepare("UPDATE sales SET buyer_gstin = ?, buyer_name = ?, buyer_address = ? WHERE id = ?").run(gstin, name, address, saleId)
  db.prepare("INSERT INTO buyers (gstin, name, address, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(gstin) DO UPDATE SET name = excluded.name, address = excluded.address, updated_at = excluded.updated_at")
    .run(gstin, name, address, at)
}

/** A business buyer billed here before */
export function findBuyer(db: Db, gstin: string): Buyer | null {
  return (db.prepare("SELECT gstin, name, address FROM buyers WHERE gstin = ?").get(cleanGstin(gstin)) as Buyer | undefined) ?? null
}

function cleanCustomer(customer: Customer): Customer {
  const problem = customerProblem(customer)
  if (problem) throw new InvalidSaleError(problem)
  return { phone: mobileOf(customer.phone) as string, name: customer.name.trim() }
}

/**
 * On the bill, and remembered. A known customer keeps the name they have: only a manager changes it (Customers, F2);
 * a name given for a number without one is kept for next time. Returns the customer as the bill has them.
 */
function keepCustomer(db: Db, saleId: string, { phone, name }: Customer, at: string): Customer {
  const kept = (findCustomer(db, phone)?.name ?? "") || name
  db.prepare("UPDATE sales SET customer_phone = ?, customer_name = ? WHERE id = ?").run(phone, kept || null, saleId)
  db.prepare("INSERT INTO customers (phone, name, updated_at) VALUES (?, ?, ?) ON CONFLICT(phone) DO UPDATE SET name = excluded.name, updated_at = excluded.updated_at")
    .run(phone, kept, at)
  return { phone, name: kept }
}

/** A customer billed here before */
export function findCustomer(db: Db, phone: string): Customer | null {
  const mobile = mobileOf(phone)
  return mobile ? ((db.prepare("SELECT phone, name FROM customers WHERE phone = ?").get(mobile) as Customer | undefined) ?? null) : null
}

/** Customers whose number ends in these 4 digits, the latest billed first: the cashier confirms the name */
export function customersEnding(db: Db, digits: string): Customer[] {
  if (!/^\d{4}$/.test(digits)) return []
  return db.prepare("SELECT phone, name FROM customers WHERE phone LIKE ? ORDER BY updated_at DESC LIMIT 8").all(`%${digits}`) as Customer[]
}

/** A line as sold, with everything Martly needs even if the product has changed by the time it syncs. */
function soldLine(line: CartLine) {
  const { id, barcode, name, hsn, gstRate, pricePaise, mrpPaise, byWeight } = line.product
  return { productId: id, barcode, name, hsn, gstRate, pricePaise, mrpPaise, byWeight, qty: line.qty, discountPaise: offPaise(line), ...lineTotals(line) }
}

function insertLines(db: Db, saleId: string, lines: CartLine[]): void {
  const insert = db.prepare(
    `INSERT INTO sale_lines (sale_id, line_no, product_id, qty, price_paise, barcode, name, name_ta, hsn, gst_rate, by_weight, mrp_paise, discount_paise)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
  lines.forEach((line, i) => {
    const { product: p, qty } = line
    insert.run(saleId, i + 1, p.id, qty, p.pricePaise, p.barcode, p.name, p.nameTa, p.hsn, p.gstRate, p.byWeight ? 1 : 0, p.mrpPaise, offPaise(line))
  })
}

function insertPayments(db: Db, saleId: string, payments: Payment[]): void {
  const insert = db.prepare(
    "INSERT INTO sale_payments (sale_id, part_no, method, amount_paise, reference) VALUES (?, ?, ?, ?, ?)",
  )
  payments.forEach((p, i) => insert.run(saleId, i + 1, p.method, p.amountPaise, p.reference?.trim() || null))
}
