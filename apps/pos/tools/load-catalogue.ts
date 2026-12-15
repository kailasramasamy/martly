/**
 * Loads a catalogue file into a counter's database, until products sync down from Martly. Close the POS first.
 * The file comes from: cd apps/api && pnpm export:pos-catalogue "PSB Store" <file.json>
 * Run: pnpm --filter @martly/pos load-catalogue <file.json> <pos.db>
 */
import { existsSync, readFileSync } from "node:fs"
import { loadCatalogue } from "../src/main/catalogue"
import { openDatabase } from "../src/main/db"
import type { CatalogueItem } from "../src/shared/items"

const [file, dbFile] = process.argv.slice(2)
if (!file || !dbFile) throw new Error("Usage: load-catalogue <file.json> <pos.db>")
if (!existsSync(dbFile)) throw new Error(`No counter database at ${dbFile}: start the POS once first`)

const items = JSON.parse(readFileSync(file, "utf8")) as CatalogueItem[]
const db = openDatabase(dbFile)
const repeated = loadCatalogue(db, items)
const { n } = db.prepare("SELECT COUNT(*) AS n FROM products").get() as { n: number }
db.close()
console.log(`${items.length} items loaded; the counter now has ${n}`)
if (repeated.length > 0) console.log(`Barcodes on more than one item, kept on the first: ${repeated.join(", ")}`)
