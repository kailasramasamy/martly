import Database from "better-sqlite3"

export type Db = Database.Database
export const { SqliteError } = Database

/**
 * Each counter keeps its own SQLite file on its own disk (never on a network share).
 * synchronous=FULL so a power cut cannot lose a bill that was already printed.
 */
export function openDatabase(file: string): Db {
  const db = new Database(file)
  db.pragma("journal_mode = WAL")
  db.pragma("synchronous = FULL")
  db.pragma("foreign_keys = ON")
  migrate(db)
  return db
}

export const MIGRATIONS: string[] = [
  `CREATE TABLE products (
     id TEXT PRIMARY KEY,
     barcode TEXT NOT NULL UNIQUE,
     name TEXT NOT NULL,
     name_ta TEXT,
     hsn TEXT NOT NULL,
     gst_rate REAL NOT NULL,
     price_paise INTEGER NOT NULL
   );
   CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
   CREATE TABLE invoice_series (series TEXT PRIMARY KEY, last_no INTEGER NOT NULL);
   CREATE TABLE sales (
     id TEXT PRIMARY KEY,
     invoice_no TEXT NOT NULL UNIQUE,
     created_at TEXT NOT NULL,
     gross_paise INTEGER NOT NULL,
     taxable_paise INTEGER NOT NULL,
     cgst_paise INTEGER NOT NULL,
     sgst_paise INTEGER NOT NULL,
     round_off_paise INTEGER NOT NULL,
     payable_paise INTEGER NOT NULL,
     tendered_paise INTEGER NOT NULL
   );
   CREATE TABLE sale_lines (
     sale_id TEXT NOT NULL REFERENCES sales(id),
     line_no INTEGER NOT NULL,
     product_id TEXT NOT NULL REFERENCES products(id),
     qty INTEGER NOT NULL,
     price_paise INTEGER NOT NULL,
     PRIMARY KEY (sale_id, line_no)
   );
   -- Events waiting to be pushed to Martly; event_id makes a resend harmless
   CREATE TABLE outbox (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     event_id TEXT NOT NULL UNIQUE,
     kind TEXT NOT NULL,
     payload TEXT NOT NULL,
     created_at TEXT NOT NULL,
     synced_at TEXT
   );`,
  // image_url: product photo on Martly's CDN; thumb_of: the image_url the cached thumbnail was made from
  `ALTER TABLE products ADD COLUMN image_url TEXT;
   ALTER TABLE products ADD COLUMN thumb_of TEXT;`,
  // photos cached before the large size existed are made again with both sizes
  `UPDATE products SET thumb_of = NULL;`,
  // a bill can be paid in parts; sales.tendered_paise keeps the total handed over
  `CREATE TABLE sale_payments (
     sale_id TEXT NOT NULL REFERENCES sales(id),
     part_no INTEGER NOT NULL,
     method TEXT NOT NULL CHECK (method IN ('cash', 'upi', 'card')),
     amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
     reference TEXT,
     PRIMARY KEY (sale_id, part_no)
   );
   INSERT INTO sale_payments (sale_id, part_no, method, amount_paise)
     SELECT id, 1, 'cash', tendered_paise FROM sales WHERE tendered_paise > 0;`,
  // a bill keeps what was printed on it, whatever happens to the product later
  `ALTER TABLE sale_lines ADD COLUMN barcode TEXT;
   ALTER TABLE sale_lines ADD COLUMN name TEXT;
   ALTER TABLE sale_lines ADD COLUMN name_ta TEXT;
   ALTER TABLE sale_lines ADD COLUMN hsn TEXT;
   ALTER TABLE sale_lines ADD COLUMN gst_rate REAL;
   UPDATE sale_lines SET (barcode, name, name_ta, hsn, gst_rate) =
     (SELECT barcode, name, name_ta, hsn, gst_rate FROM products WHERE id = product_id);`,
  // printed_at: first time the receipt went to the printer; bills from before this are taken as printed
  `ALTER TABLE sales ADD COLUMN printed_at TEXT;
   UPDATE sales SET printed_at = created_at;
   CREATE INDEX sales_created_at ON sales(created_at);`,
  // unpaid bills: the one on screen (id 'current') and held ones; lines is JSON, as they change constantly and are never reported on
  `CREATE TABLE open_bills (
     id TEXT PRIMARY KEY,
     note TEXT,
     lines TEXT NOT NULL,
     saved_at TEXT NOT NULL
   );`,
  // the shop's real items: many have no barcode, some no GST rate yet, and each has a category and brand. SQLite can't drop NOT NULL,
  // so the table is made again; the foreign key from sale_lines is checked once, at the end
  `PRAGMA defer_foreign_keys = ON;
   CREATE TABLE products_old AS SELECT * FROM products ORDER BY rowid;
   DROP TABLE products;
   CREATE TABLE products (
     id TEXT PRIMARY KEY,
     barcode TEXT UNIQUE,
     name TEXT NOT NULL,
     name_ta TEXT,
     hsn TEXT NOT NULL,
     gst_rate REAL,
     price_paise INTEGER NOT NULL,
     image_url TEXT,
     thumb_of TEXT,
     category TEXT NOT NULL DEFAULT 'Uncategorised',
     subcategory TEXT NOT NULL DEFAULT 'Other',
     brand TEXT,
     food TEXT,
     stocked INTEGER NOT NULL DEFAULT 1
   );
   INSERT INTO products (id, barcode, name, name_ta, hsn, gst_rate, price_paise, image_url, thumb_of)
     SELECT id, barcode, name, name_ta, hsn, gst_rate, price_paise, image_url, thumb_of FROM products_old ORDER BY rowid;
   DROP TABLE products_old;
   CREATE INDEX sale_lines_product ON sale_lines(product_id);`,
  // money given back: returns (each with a credit note number) and cancelled bills; the bill itself never changes
  `CREATE TABLE refunds (
     id TEXT PRIMARY KEY,
     sale_id TEXT NOT NULL REFERENCES sales(id),
     kind TEXT NOT NULL CHECK (kind IN ('return', 'cancel')),
     number TEXT UNIQUE,
     created_at TEXT NOT NULL,
     reason TEXT NOT NULL,
     method TEXT NOT NULL CHECK (method IN ('cash', 'upi', 'card')),
     item_count INTEGER NOT NULL,
     gross_paise INTEGER NOT NULL,
     taxable_paise INTEGER NOT NULL,
     cgst_paise INTEGER NOT NULL,
     sgst_paise INTEGER NOT NULL,
     round_off_paise INTEGER NOT NULL,
     refund_paise INTEGER NOT NULL CHECK (refund_paise >= 0),
     printed_at TEXT,
     CHECK ((kind = 'return') = (number IS NOT NULL))
   );
   CREATE TABLE refund_lines (
     refund_id TEXT NOT NULL REFERENCES refunds(id),
     line_no INTEGER NOT NULL,
     qty INTEGER NOT NULL CHECK (qty > 0),
     PRIMARY KEY (refund_id, line_no)
   );
   CREATE INDEX refunds_sale ON refunds(sale_id);
   CREATE INDEX refunds_created_at ON refunds(created_at);
   CREATE UNIQUE INDEX refunds_one_cancel ON refunds(sale_id) WHERE kind = 'cancel';`,
  // the Martly listing a product follows: usually its own id, another when the item was listed again
  `ALTER TABLE products ADD COLUMN listing_id TEXT;
   UPDATE products SET listing_id = id WHERE id NOT LIKE 'sample-%';
   CREATE INDEX products_listing ON products(listing_id);`,
  // a return made by mistake and undone the same day: its credit note keeps its number but no longer counts
  `CREATE TABLE refund_undos (
     id TEXT PRIMARY KEY,
     refund_id TEXT NOT NULL UNIQUE REFERENCES refunds(id),
     created_at TEXT NOT NULL,
     reason TEXT NOT NULL,
     method TEXT NOT NULL CHECK (method IN ('cash', 'upi', 'card')),
     printed_at TEXT
   );`,
  // who is at the counter, and their cash: each manager has their own PIN now; the shared one is asked for once more, to set up the first of them
  `CREATE TABLE staff (
     id TEXT PRIMARY KEY,
     name TEXT NOT NULL COLLATE NOCASE UNIQUE,
     role TEXT NOT NULL CHECK (role IN ('cashier', 'manager')),
     pin TEXT NOT NULL,
     active INTEGER NOT NULL DEFAULT 1,
     created_at TEXT NOT NULL
   );
   CREATE TABLE shifts (
     id TEXT PRIMARY KEY,
     staff_id TEXT NOT NULL REFERENCES staff(id),
     opened_at TEXT NOT NULL,
     opening_paise INTEGER NOT NULL CHECK (opening_paise >= 0),
     closed_at TEXT,
     closed_by TEXT REFERENCES staff(id),
     approved_by TEXT REFERENCES staff(id),
     counted_paise INTEGER,
     expected_paise INTEGER,
     counts TEXT NOT NULL DEFAULT '[]',
     printed_at TEXT
   );
   CREATE UNIQUE INDEX shifts_one_open ON shifts((1)) WHERE closed_at IS NULL;
   CREATE TABLE cash_movements (
     id TEXT PRIMARY KEY,
     shift_id TEXT NOT NULL REFERENCES shifts(id),
     staff_id TEXT NOT NULL REFERENCES staff(id),
     kind TEXT NOT NULL CHECK (kind IN ('in', 'out')),
     amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
     reason TEXT NOT NULL,
     created_at TEXT NOT NULL
   );
   CREATE INDEX cash_movements_shift ON cash_movements(shift_id);
   ALTER TABLE sales ADD COLUMN staff_id TEXT REFERENCES staff(id);
   ALTER TABLE sales ADD COLUMN shift_id TEXT REFERENCES shifts(id);
   ALTER TABLE refunds ADD COLUMN staff_id TEXT REFERENCES staff(id);
   ALTER TABLE refunds ADD COLUMN shift_id TEXT REFERENCES shifts(id);
   ALTER TABLE refunds ADD COLUMN approved_by TEXT REFERENCES staff(id);
   ALTER TABLE refund_undos ADD COLUMN staff_id TEXT REFERENCES staff(id);
   ALTER TABLE refund_undos ADD COLUMN shift_id TEXT REFERENCES shifts(id);
   ALTER TABLE refund_undos ADD COLUMN approved_by TEXT REFERENCES staff(id);
   CREATE INDEX sales_shift ON sales(shift_id);
   CREATE INDEX refunds_shift ON refunds(shift_id);
   CREATE INDEX refund_undos_shift ON refund_undos(shift_id);
   DELETE FROM settings WHERE key = 'manager_pin_tries';`,
  // cash moved after a count needs a manager; later copies of its slip are marked
  `ALTER TABLE cash_movements ADD COLUMN approved_by TEXT REFERENCES staff(id);
   ALTER TABLE cash_movements ADD COLUMN printed_at TEXT;`,
  // items that aren't in the list, billed at a typed price: unlisted_code is what was scanned (barcode stays empty, so scans don't find them);
  // open bills also keep the scans that found nothing
  `ALTER TABLE products ADD COLUMN unlisted_code TEXT;
   ALTER TABLE products ADD COLUMN entered_by TEXT REFERENCES staff(id);
   ALTER TABLE products ADD COLUMN approved_by TEXT REFERENCES staff(id);
   CREATE INDEX products_unlisted ON products(unlisted_code) WHERE unlisted_code IS NOT NULL;
   ALTER TABLE open_bills ADD COLUMN missed TEXT NOT NULL DEFAULT '[]';`,
  // items sold by weight have a price for a kilo, kept apart from the catalogue's price so loading that never undoes it;
  // their quantities are grams, on bills marked by by_weight
  `ALTER TABLE products ADD COLUMN kg_price_paise INTEGER CHECK (kg_price_paise > 0);
   ALTER TABLE sale_lines ADD COLUMN by_weight INTEGER NOT NULL DEFAULT 0;`,
  // the MRP, and a second one while old and new packs are both on the shelf (set on the counter, so loading the catalogue leaves it);
  // packs with the second one are billed as a row of their own, which only bills refer to (second_of: the item it belongs to)
  `ALTER TABLE products ADD COLUMN mrp_paise INTEGER CHECK (mrp_paise > 0);
   ALTER TABLE products ADD COLUMN second_mrp_paise INTEGER CHECK (second_mrp_paise > 0);
   ALTER TABLE products ADD COLUMN second_price_paise INTEGER CHECK (second_price_paise > 0);
   ALTER TABLE products ADD COLUMN second_of TEXT REFERENCES products(id);
   ALTER TABLE sale_lines ADD COLUMN mrp_paise INTEGER;`,
  // a manager changes a price or MRP on the counter until Martly sync comes: who and when is kept, and
  // price_set_here marks the items whose price came from the counter, until the next catalogue load replaces it
  `CREATE TABLE price_changes (
     id INTEGER PRIMARY KEY,
     product_id TEXT NOT NULL REFERENCES products(id),
     staff_id TEXT NOT NULL REFERENCES staff(id),
     old_price_paise INTEGER NOT NULL,
     new_price_paise INTEGER NOT NULL,
     old_mrp_paise INTEGER,
     new_mrp_paise INTEGER,
     changed_at TEXT NOT NULL
   );
   ALTER TABLE products ADD COLUMN price_set_here INTEGER NOT NULL DEFAULT 0;`,
  // barcodes managers scan onto items on the counter; barcode_set_here keeps one through catalogue loads while Martly has none
  `CREATE TABLE barcode_changes (
     id INTEGER PRIMARY KEY,
     product_id TEXT NOT NULL REFERENCES products(id),
     staff_id TEXT NOT NULL REFERENCES staff(id),
     old_barcode TEXT,
     new_barcode TEXT NOT NULL,
     changed_at TEXT NOT NULL
   );
   ALTER TABLE products ADD COLUMN barcode_set_here INTEGER NOT NULL DEFAULT 0;`,
  // the drawer opened with F9, not by a sale; one opened before a shift starts belongs to the shift started next
  `CREATE TABLE drawer_openings (
     id INTEGER PRIMARY KEY,
     staff_id TEXT NOT NULL REFERENCES staff(id),
     shift_id TEXT REFERENCES shifts(id),
     place TEXT NOT NULL,
     opened_at TEXT NOT NULL
   );`,
  // more barcodes for one item (old and new packs), added on the counter; products.barcode stays the main one.
  // action: set (a barcode replaced, before there were several), add or remove; old_barcode is the one removed
  `CREATE TABLE extra_barcodes (
     barcode TEXT PRIMARY KEY,
     product_id TEXT NOT NULL REFERENCES products(id),
     added_at TEXT NOT NULL
   );
   ALTER TABLE barcode_changes ADD COLUMN action TEXT NOT NULL DEFAULT 'set';`,
  // the drawer opened from F6 with no sale (place no-sale): why, and the manager who allowed it for a cashier.
  // bill_changes: what came off a bill before it was paid, so a short drawer can be looked into
  `ALTER TABLE drawer_openings ADD COLUMN reason TEXT;
   ALTER TABLE drawer_openings ADD COLUMN approved_by TEXT REFERENCES staff(id);
   CREATE TABLE bill_changes (
     id INTEGER PRIMARY KEY,
     kind TEXT NOT NULL,
     staff_id TEXT NOT NULL REFERENCES staff(id),
     shift_id TEXT REFERENCES shifts(id),
     what TEXT NOT NULL,
     qty_text TEXT NOT NULL,
     amount_paise INTEGER NOT NULL,
     at TEXT NOT NULL
   );
   CREATE INDEX bill_changes_at ON bill_changes (at);
   CREATE INDEX drawer_openings_at ON drawer_openings (opened_at);`,
  // discounts: paise off each line (its own and its share of the bill's), and in all; gross_paise is after them.
  // discount_approved_by: the manager whose PIN let a cashier go over the limit
  `ALTER TABLE sale_lines ADD COLUMN discount_paise INTEGER NOT NULL DEFAULT 0;
   ALTER TABLE sales ADD COLUMN discount_paise INTEGER NOT NULL DEFAULT 0;
   ALTER TABLE sales ADD COLUMN discount_approved_by TEXT REFERENCES staff(id);
   ALTER TABLE refunds ADD COLUMN discount_paise INTEGER NOT NULL DEFAULT 0;`,
  // business bills: the buyer as printed on this bill; buyers remembers each by GSTIN for the next bill
  `ALTER TABLE sales ADD COLUMN buyer_gstin TEXT;
   ALTER TABLE sales ADD COLUMN buyer_name TEXT;
   ALTER TABLE sales ADD COLUMN buyer_address TEXT;
   CREATE TABLE buyers (
     gstin TEXT PRIMARY KEY,
     name TEXT NOT NULL,
     address TEXT NOT NULL,
     updated_at TEXT NOT NULL
   );
   CREATE INDEX sales_buyer ON sales (buyer_gstin) WHERE buyer_gstin IS NOT NULL;`,
  // counter customers by mobile number: on the bill, and remembered for their next one; Martly matches the number to its customer
  `ALTER TABLE sales ADD COLUMN customer_phone TEXT;
   ALTER TABLE sales ADD COLUMN customer_name TEXT;
   CREATE TABLE customers (
     phone TEXT PRIMARY KEY,
     name TEXT NOT NULL,
     updated_at TEXT NOT NULL
   );
   CREATE INDEX sales_customer ON sales (customer_phone) WHERE customer_phone IS NOT NULL;`,
  // loyalty points on this counter: a row for each change, so the balance is their sum and sync can send them to Martly
  `ALTER TABLE sales ADD COLUMN points_spent INTEGER NOT NULL DEFAULT 0;
   ALTER TABLE sales ADD COLUMN points_earned INTEGER NOT NULL DEFAULT 0;
   ALTER TABLE sales ADD COLUMN points_balance INTEGER;
   ALTER TABLE refunds ADD COLUMN points_back INTEGER NOT NULL DEFAULT 0;
   CREATE TABLE points_entries (
     id INTEGER PRIMARY KEY,
     phone TEXT NOT NULL,
     kind TEXT NOT NULL CHECK (kind IN ('earn', 'spend', 'unearn', 'unspend')),
     points INTEGER NOT NULL,
     sale_id TEXT REFERENCES sales(id),
     refund_id TEXT REFERENCES refunds(id),
     undo_id TEXT REFERENCES refund_undos(id),
     created_at TEXT NOT NULL
   );
   CREATE INDEX points_phone ON points_entries (phone);
   CREATE INDEX points_sale ON points_entries (sale_id);`,
]

function migrate(db: Db): void {
  const current = db.pragma("user_version", { simple: true }) as number
  MIGRATIONS.slice(current).forEach((sql, i) => {
    db.transaction(() => {
      db.exec(sql)
      db.pragma(`user_version = ${current + i + 1}`)
    })()
  })
}
