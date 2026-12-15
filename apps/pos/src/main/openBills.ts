import { randomUUID } from "node:crypto"
import { addToCart, billTotals, formatRupees } from "../shared/billing"
import type { HeldBill, OpenBillLine, RestoredBill } from "../shared/types"
import type { Db } from "./db"
import { findByIds } from "./products"

/** The bill on screen has this id; held bills have their own. Neither has a bill number until it's paid. */
const CURRENT = "current"

interface OpenBillRow {
  id: string
  note: string | null
  lines: string
  saved_at: string
}

const parseLines = (row: OpenBillRow) => JSON.parse(row.lines) as OpenBillLine[]

function store(db: Db, id: string, lines: OpenBillLine[], note: string | null): void {
  db.prepare("INSERT OR REPLACE INTO open_bills (id, note, lines, saved_at) VALUES (?, ?, ?, ?)")
    .run(id, note, JSON.stringify(lines), new Date().toISOString())
}

function find(db: Db, id: string): OpenBillRow | undefined {
  return db.prepare("SELECT * FROM open_bills WHERE id = ?").get(id) as OpenBillRow | undefined
}

const remove = (db: Db, id: string) => db.prepare("DELETE FROM open_bills WHERE id = ?").run(id)

/** Called after every change on screen, so a power cut loses nothing. */
export function saveCurrentBill(db: Db, lines: OpenBillLine[]): void {
  if (lines.length === 0) remove(db, CURRENT)
  else store(db, CURRENT, lines, find(db, CURRENT)?.note ?? null)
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
export function holdBill(db: Db, lines: OpenBillLine[], note: string): void {
  if (lines.length === 0) throw new RangeError("There is nothing to hold")
  db.transaction(() => {
    store(db, randomUUID(), lines, note.trim().slice(0, 60) || null)
    remove(db, CURRENT)
  })()
}

/** Held bills, the longest waiting first. */
export function listHeldBills(db: Db): HeldBill[] {
  const rows = db.prepare("SELECT * FROM open_bills WHERE id <> ? ORDER BY saved_at, rowid").all(CURRENT) as OpenBillRow[]
  return rows.map((row) => {
    const lines = parseLines(row)
    return {
      id: row.id,
      note: row.note,
      savedAt: row.saved_at,
      itemCount: lines.reduce((sum, l) => sum + l.qty, 0),
      payablePaise: Math.round(lines.reduce((sum, l) => sum + l.qty * l.pricePaise, 0) / 100) * 100,
      lines,
    }
  })
}

/** Makes a held bill the one on screen, holding the one that was there in the same step; null when it's no longer held. */
export function resumeHeldBill(db: Db, id: string, onScreen: OpenBillLine[]): RestoredBill | null {
  return db.transaction(() => {
    const row = id === CURRENT ? undefined : find(db, id)
    if (!row) return null
    if (onScreen.length > 0) holdBill(db, onScreen, find(db, CURRENT)?.note ?? "")
    store(db, CURRENT, parseLines(row), row.note)
    remove(db, id)
    return restore(db, row)
  })()
}

/** Today's products and prices for saved lines, with what the cashier should tell the customer about. */
function restore(db: Db, row: OpenBillRow): RestoredBill {
  const saved = parseLines(row)
  const products = findByIds(db, saved.map((l) => l.productId))
  const changes: string[] = []
  let lines: RestoredBill["lines"] = []
  for (const { productId, name, qty, pricePaise } of saved) {
    const product = products.get(productId)
    if (!product) {
      changes.push(`${name} is no longer sold and was taken off`)
      continue
    }
    if (product.pricePaise !== pricePaise) changes.push(`${product.name} is now ₹${formatRupees(product.pricePaise)} (was ₹${formatRupees(pricePaise)})`)
    lines = addToCart(lines, product, qty)
  }
  return { note: row.note, lines, changes, itemCount: billTotals(lines).itemCount }
}
