import { randomUUID } from "node:crypto"
import { addToCart, billTotals, formatRupees } from "../shared/billing"
import { discountOn, isDiscount } from "../shared/discounts"
import type { HeldBill, OpenBill, OpenBillLine, RestoredBill } from "../shared/types"
import type { MissedScan } from "../shared/unlisted"
import { amountPaise, pieces } from "../shared/weight"
import type { Db } from "./db"
import { findByIds } from "./products"

/** The bill on screen has this id; held bills have their own. Neither has a bill number until it's paid. */
const CURRENT = "current"

interface OpenBillRow {
  id: string
  note: string | null
  lines: string
  missed: string
  saved_at: string
}

/** byWeight is missing on bills held before there were weights */
type SavedLine = Omit<OpenBillLine, "byWeight"> & { byWeight?: boolean }
const parseBill = (row: OpenBillRow): OpenBill => ({ lines: (JSON.parse(row.lines) as SavedLine[]).map((l) => ({ ...l, byWeight: l.byWeight ?? false })), missed: JSON.parse(row.missed) as MissedScan[] })
const afterDiscount = (l: OpenBillLine) => {
  const amount = amountPaise(l, l.qty)
  return amount - (isDiscount(l.discount) ? discountOn(l.discount, amount) : 0)
}
const isEmpty = ({ lines, missed }: OpenBill) => lines.length === 0 && missed.length === 0

function store(db: Db, id: string, { lines, missed }: OpenBill, note: string | null): void {
  db.prepare("INSERT OR REPLACE INTO open_bills (id, note, lines, missed, saved_at) VALUES (?, ?, ?, ?, ?)")
    .run(id, note, JSON.stringify(lines), JSON.stringify(missed), new Date().toISOString())
}

function find(db: Db, id: string): OpenBillRow | undefined {
  return db.prepare("SELECT * FROM open_bills WHERE id = ?").get(id) as OpenBillRow | undefined
}

const remove = (db: Db, id: string) => db.prepare("DELETE FROM open_bills WHERE id = ?").run(id)

/** Called after every change on screen, so a power cut loses nothing. */
export function saveCurrentBill(db: Db, bill: OpenBill): void {
  if (isEmpty(bill)) remove(db, CURRENT)
  else store(db, CURRENT, bill, find(db, CURRENT)?.note ?? null)
}

/** How much is on the bill on screen: rows of items, and red rows of scans not in the list */
export function currentBillSize(db: Db): { items: number; red: number } {
  const row = find(db, CURRENT)
  const bill = row ? parseBill(row) : { lines: [], missed: [] }
  return { items: bill.lines.length, red: bill.missed.length }
}

/** What to ask before the POS closes with a bill on screen; null when the bill is empty */
export function closeQuestion({ items, red }: { items: number; red: number }): string | null {
  const what = [items > 0 && `${items} item${items === 1 ? "" : "s"}`, red > 0 && `${red} red row${red === 1 ? "" : "s"}`].filter(Boolean).join(" and ")
  return what ? `A bill with ${what} is open. Close the POS anyway?` : null
}

/** Part of saving a sale: once paid, the bill must not come back as unfinished. */
export function discardCurrentBill(db: Db): void {
  remove(db, CURRENT)
}

export function loadCurrentBill(db: Db): RestoredBill | null {
  const row = find(db, CURRENT)
  return row ? restore(db, row) : null
}

/** Puts the bill on screen aside. One step, so a power cut never leaves it in both places or neither. */
export function holdBill(db: Db, bill: OpenBill, note: string): void {
  if (isEmpty(bill)) throw new RangeError("There is nothing to hold")
  db.transaction(() => {
    store(db, randomUUID(), bill, note.trim().slice(0, 60) || null)
    remove(db, CURRENT)
  })()
}

/** Held bills, the longest waiting first. */
export function listHeldBills(db: Db): HeldBill[] {
  const rows = db.prepare("SELECT * FROM open_bills WHERE id <> ? ORDER BY saved_at, rowid").all(CURRENT) as OpenBillRow[]
  return rows.map((row) => {
    const { lines, missed } = parseBill(row)
    return {
      id: row.id,
      note: row.note,
      savedAt: row.saved_at,
      itemCount: lines.reduce((sum, l) => sum + pieces(l, l.qty), 0),
      payablePaise: Math.round(lines.reduce((sum, l) => sum + afterDiscount(l), 0) / 100) * 100,
      lines,
      missed,
    }
  })
}

/** Makes a held bill the one on screen, holding the one that was there in the same step; null when it's no longer held. */
export function resumeHeldBill(db: Db, id: string, onScreen: OpenBill): RestoredBill | null {
  return db.transaction(() => {
    const row = id === CURRENT ? undefined : find(db, id)
    if (!row) return null
    if (!isEmpty(onScreen)) holdBill(db, onScreen, find(db, CURRENT)?.note ?? "")
    store(db, CURRENT, parseBill(row), row.note)
    remove(db, id)
    return restore(db, row)
  })()
}

/** Today's products and prices for saved lines, with what the cashier should tell the customer about. */
function restore(db: Db, row: OpenBillRow): RestoredBill {
  const { lines: saved, missed } = parseBill(row)
  const products = findByIds(db, saved.map((l) => l.productId))
  const changes: string[] = []
  let lines: RestoredBill["lines"] = []
  for (const { productId, name, qty, pricePaise, byWeight, discount } of saved) {
    const product = products.get(productId)
    if (!product) {
      changes.push(`${name} is no longer sold and was taken off`)
      continue
    }
    if (product.byWeight !== byWeight) {
      changes.push(`${name} is sold ${product.byWeight ? "by weight" : "by the piece"} now and was taken off: add it again`)
      continue
    }
    if (product.pricePaise !== pricePaise) changes.push(`${product.name} is now ₹${formatRupees(product.pricePaise)} (was ₹${formatRupees(pricePaise)})`)
    lines = addToCart(lines, product, qty)
    // a discount in % goes with today's price; one in rupees stays as it was given
    if (isDiscount(discount)) lines = lines.map((l) => (l.product.id === product.id ? { ...l, discount } : l))
  }
  return { note: row.note, lines, missed, changes, itemCount: billTotals(lines).itemCount }
}
