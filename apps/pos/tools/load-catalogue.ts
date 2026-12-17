/**
 * Loads a catalogue file into a counter's database, until products sync down from Martly. Close the POS first.
 * The file comes from: cd apps/api && pnpm export:pos-catalogue "PSB Store" <file.json>
 * Run: pnpm --filter @martly/pos load-catalogue <file.json> <pos.db>
 */
import { existsSync, readFileSync } from "node:fs"
import { loadCatalogue } from "../src/main/catalogue"
import { openDatabase } from "../src/main/db"
import { counterBarcodes } from "../src/main/barcodes"
import { counterPrices } from "../src/main/prices"
import type { CatalogueItem } from "../src/shared/items"

const [file, dbFile] = process.argv.slice(2)
if (!file || !dbFile) throw new Error("Usage: load-catalogue <file.json> <pos.db>")
if (!existsSync(dbFile)) throw new Error(`No counter database at ${dbFile}: start the POS once first`)

const items = JSON.parse(readFileSync(file, "utf8")) as CatalogueItem[]
const db = openDatabase(dbFile)
const setHere = counterPrices(db)
const codedHere = counterBarcodes(db)
const repeated = loadCatalogue(db, items)
const rupees = (paise: number | null) => (paise === null ? "none" : `₹${paise / 100}`)
const nowRow = db.prepare("SELECT price_paise AS pricePaise, mrp_paise AS mrpPaise, price_set_here AS setHere FROM products WHERE id = ?")
// Martly's list is the main record: prices changed on the counter give way to it, and are named so they can be copied into Martly
const replaced = setHere.flatMap((p) => {
  const now = nowRow.get(p.id) as { pricePaise: number; mrpPaise: number | null; setHere: number }
  return now.setHere === 0 && (now.pricePaise !== p.pricePaise || now.mrpPaise !== p.mrpPaise) ? [`  ${p.name}: counter ${rupees(p.pricePaise)} MRP ${rupees(p.mrpPaise)}, Martly ${rupees(now.pricePaise)} MRP ${rupees(now.mrpPaise)}`] : []
})
// a barcode added on the counter stays while Martly has none; once Martly has one, Martly's is used
const barcodeRow = db.prepare("SELECT barcode, barcode_set_here AS setHere FROM products WHERE id = ?")
const recoded = codedHere.flatMap((p) => {
  const now = barcodeRow.get(p.id) as { barcode: string | null; setHere: number }
  return now.setHere === 0 && now.barcode !== p.barcode ? [`  ${p.name}: counter ${p.barcode}, Martly ${now.barcode ?? "none"}`] : []
})
const { n } = db.prepare("SELECT COUNT(*) AS n FROM products").get() as { n: number }
db.close()
console.log(`${items.length} items loaded; the counter now has ${n}`)
const aboveMrp = items.filter((i) => i.stocked && i.mrpPaise && i.pricePaise > i.mrpPaise)
// the counter refuses to bill these: fix the price or MRP in Martly, then export and load again
if (aboveMrp.length > 0) console.log(`Priced above their MRP, can't be billed until fixed in Martly:\n${aboveMrp.map((i) => `  ${i.name}: ₹${i.pricePaise / 100} above MRP ₹${i.mrpPaise! / 100}`).join("\n")}`)
if (replaced.length > 0) console.log(`Prices changed on the counter, now Martly's again:\n${replaced.join("\n")}`)
if (recoded.length > 0) console.log(`Barcodes added on the counter, replaced by Martly's:\n${recoded.join("\n")}`)
if (repeated.length > 0) console.log(`Barcodes on more than one item, kept on the first: ${repeated.join(", ")}`)
