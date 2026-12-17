import type { BillPoints } from "./points"
import type { Customer, CustomerSummary } from "./customers"
import type { Buyer } from "./gstin"
import type { Discount, LineOff } from "./discounts"
import type { BillChangeInput, CounterRecord } from "./counterRecord"
import type { ClockStatus } from "./clock"
import type { BackupFile, BackupStatus, Restored, RestoreInput } from "./backup"
import type { CashCount, CashMovement, CountResult, DrawerPlace, MovementInput, Session, ShiftReport } from "./cash"
import type { Staff, StaffChange, StaffInput } from "./staff"
import type { MoneyRequest, PendingMoney, Refund, RefundInput } from "./refunds"
import type { CheckedItems, ItemBarcode, ItemCheck } from "./itemChecks"
import type { Item, ItemQuery, ItemResults, ItemSales } from "./items"
import type { Payment, PaymentMethod } from "./payments"
import type { SecondPrice } from "./mrp"
import type { Days, SalesReport } from "./salesReport"
import type { MissedScan, UnlistedInput, UnlistedItem } from "./unlisted"

/** Money is always integer paise; selling prices are GST-inclusive (MRP-style). */
export interface Product {
  id: string
  /** Null for items the shop has no barcode for: found by name */
  barcode: string | null
  name: string
  nameTa: string | null
  hsn: string
  /** Null when the shop hasn't set it; the bill then counts no GST and says so */
  gstRate: number | null
  /** For one piece, or for a kilo of an item sold by weight */
  pricePaise: number
  byWeight: boolean
  /** Printed on the pack; null when it isn't known, or the item is sold by weight */
  mrpPaise: number | null
  /** Packs with another MRP are sold too: which one it is has to be asked */
  second: SecondPrice | null
}

export interface CartLine {
  product: Product
  /** Pieces, or grams of an item sold by weight */
  qty: number
  /** The item's own discount, as typed (%) */
  discount?: Discount
  /** Paise off, with the bill's discount shared in; what GST and returns go by */
  off?: LineOff
}

export interface LineTotals {
  amountPaise: number
  taxablePaise: number
  cgstPaise: number
  sgstPaise: number
}

export interface BillTotals {
  itemCount: number
  grossPaise: number
  taxablePaise: number
  cgstPaise: number
  sgstPaise: number
  roundOffPaise: number
  payablePaise: number
  /** Taken off the items' prices: grossPaise is after it */
  discountPaise: number
}

/** Besides the payments: a discount on the whole bill, a manager's PIN for one over the limit, and a business buyer */
export interface CheckoutExtras {
  billDiscount: Discount | null
  pin: string
  buyer: Buyer | null
  customer: Customer | null
  /** Points to spend */
  points: number
}

/** Prices and totals are recomputed in the main process from its own product table. */
export interface SaleInput {
  /** byWeight: how the cashier saw it, so grams are never taken for pieces */
  lines: { productId: string; qty: number; byWeight?: boolean; discount?: Discount }[]
  /** One or more parts (cash, UPI, card) that together cover the bill */
  payments: Payment[]
  /** Off the whole bill, shared over its lines */
  billDiscount?: Discount
  /** A manager's PIN, when a cashier's discount is over the limit */
  pin?: string
  /** A business bill: the buyer's GSTIN, name and address go on it */
  buyer?: Buyer
  /** The customer's mobile number, when they gave it */
  customer?: Customer
  /** Points the customer spends on this bill: taken off before cash, UPI and card */
  pointsSpent?: number
}

export interface SavedSale {
  id: string
  invoiceNo: string
  createdAt: string
  totals: BillTotals
  /** Null without a customer, or with points turned off */
  points: BillPoints | null
}

/** A line of a bill that isn't paid yet, with the name and price the cashier saw */
export interface OpenBillLine {
  productId: string
  name: string
  qty: number
  pricePaise: number
  byWeight: boolean
  discount?: Discount
}

/** A bill that isn't paid yet, with the scans on it that found no item */
export interface OpenBill {
  lines: OpenBillLine[]
  missed: MissedScan[]
}

/** An unpaid bill brought back at today's prices; changes are sentences for the cashier */
export interface RestoredBill {
  /** From when it was held, kept in case it is held again */
  note: string | null
  lines: CartLine[]
  missed: MissedScan[]
  itemCount: number
  changes: string[]
}

/** A bill put aside while the next customer is served */
export interface HeldBill extends OpenBill {
  id: string
  note: string | null
  savedAt: string
  itemCount: number
  payablePaise: number
}

/** A saved bill in the Past bills list */
export interface BillSummary {
  id: string
  invoiceNo: string
  createdAt: string
  payablePaise: number
  itemCount: number
  methods: PaymentMethod[]
  /** False until its receipt has gone to the printer once; every later copy is a duplicate */
  printed: boolean
  /** Null on bills from before there were logins */
  cashier: string | null
  cancelled: boolean
  /** Given back on credit notes so far */
  returnedPaise: number
}

/** A saved bill in full, with each product as it was when sold */
export interface SavedBill extends BillSummary {
  /** A business bill's buyer */
  buyer: Buyer | null
  customer: Customer | null
  points: BillPoints | null
  lines: CartLine[]
  totals: BillTotals
  payments: Payment[]
  /** Returns, or the cancellation, oldest first */
  refunds: Refund[]
}

/** bad: this photo will never work (missing, not an image); offline: try again on a later start */
export type ImageDownload = { status: "ok"; bytes: Uint8Array } | { status: "bad" } | { status: "offline" }

/** pending: the printer holds the data but is blocked (no paper); it prints by itself once ready */
export type PrintResult = "sent" | "pending"

export type PrinterTransport = "preview" | "tcp" | "device" | "cups"

export interface PrinterConfig {
  transport: PrinterTransport
  host: string
  port: number
  devicePath: string
  cupsQueue: string
  paperDots: number
  charsPerLine: number
}

export interface StoreInfo {
  name: string
  nameTa: string
  address: string
  phone: string
  email: string
  website: string
  gstin: string
  /** The food licence number, 14 digits; printed on bills when set */
  fssai: string
  /** The last lines of a bill, in English and Tamil; empty ones are left out */
  footer: string
  footerTa: string
  /** Prints "Returns within N days with this bill" */
  printReturnRule: boolean
  counterCode: string
  /** The shop's UPI ID (e.g. psbstores@okaxis); the payment QR is made from it. Empty: no QR shown */
  upiId: string
  /** Days after which a return is the manager's decision */
  returnDays: number
  /** Rupees short or extra at the end of a shift that need no manager */
  cashLimit: number
  /** Discount on a bill, as a % of it, that a cashier may give without a manager's PIN */
  discountLimitPct: number
  /** Payment starts with the customer's phone, which Enter skips */
  askPhone: boolean
  /** Loyalty points: see shared/points */
  pointsOn: boolean
  pointsPerHundred: number
  pointsMinSpend: number
  pointsMaxPct: number
}

export interface PosSettings {
  printer: PrinterConfig
  store: StoreInfo
}

/** The API the preload script exposes to the renderer as window.pos */
export interface PosApi {
  findByBarcode(barcode: string): Promise<Product | null>
  /** Makes a product of an item that isn't in the list, for this bill only; a high price needs a manager's PIN */
  addUnlisted(input: UnlistedInput, pin: string): Promise<Product>
  /** Sold items that still aren't in the list, for managers */
  listUnlisted(): Promise<UnlistedItem[]>
  saveSale(input: SaleInput): Promise<SavedSale>
  getSettings(): Promise<PosSettings>
  saveSettings(settings: PosSettings): Promise<void>
  backupStatus(): Promise<BackupStatus>
  /** Asks for a folder; null when none was chosen. The rest of the backup calls are for managers too */
  chooseBackupFolder(): Promise<string | null>
  /** Backs up there at once, and every day from now on */
  setBackupFolder(folder: string): Promise<BackupStatus>
  backupNow(): Promise<BackupStatus>
  /** This counter's backups in the folder, newest first; every counter's while this one has no code */
  listBackups(): Promise<BackupFile[]>
  /** Replaces everything on this counter with a backup and logs out; needs a manager's PIN */
  restoreBackup(input: RestoreInput, pin: string): Promise<Restored>
  /** docId: the bill, refund or undone return this is the paper of, so it's remembered as printed */
  print(bytes: Uint8Array, docId?: string): Promise<PrintResult>
  /** The bill on screen, saved after every change so a power cut loses nothing */
  saveCurrentBill(bill: OpenBill): Promise<void>
  loadCurrentBill(): Promise<RestoredBill | null>
  holdBill(bill: OpenBill, note: string): Promise<void>
  listHeldBills(): Promise<HeldBill[]>
  /** Puts the bill on screen (if any) on hold in its place; null, with nothing changed, when it's no longer held */
  resumeHeldBill(id: string, onScreen: OpenBill): Promise<RestoredBill | null>
  /** Latest bills, or those matching a bill number, amount or date */
  listBills(search: string): Promise<BillSummary[]>
  getBill(id: string): Promise<SavedBill | null>
  /** Before money moves by hand: rejects with the reason when the PIN or the request is refused */
  approveMoney(request: MoneyRequest, pin: string): Promise<void>
  /** The approved money has moved: saves the refund or undo */
  confirmMoney(): Promise<Refund>
  /** It hasn't: nothing is saved */
  dropMoney(): Promise<void>
  /** Approved, but the POS stopped before it was confirmed or dropped */
  pendingMoney(): Promise<PendingMoney | null>
  /** A return or a cancelled bill, refunded in cash; needs the manager PIN */
  refund(input: RefundInput, pin: string): Promise<Refund>
  session(): Promise<Session>
  /** The very first person, when nobody has been added yet; logs them in */
  /** Logs the first manager in; returns the recovery code to print */
  addFirstManager(name: string, pin: string, oldPin: string): Promise<string>
  /** For managers, with a manager's PIN: a new recovery code to print; the old one stops working */
  newRecoveryCode(pin: string): Promise<string>
  /** A manager who forgot their PIN sets a new one with the recovery code; returns the next code to print */
  recoverPin(code: string, managerId: string, pin: string): Promise<string>
  logIn(staffId: string, pin: string): Promise<void>
  logOut(): Promise<void>
  /** The cashiers list, for managers only */
  listStaff(): Promise<Staff[]>
  addStaff(input: StaffInput, managerPin: string): Promise<Staff>
  changeStaff(id: string, change: StaffChange, managerPin: string): Promise<void>
  startShift(openingPaise: number): Promise<void>
  /** The manager's PIN is needed once the cash has been counted */
  moveCash(input: MovementInput, pin: string): Promise<CashMovement>
  /** Enters a count; only then is the expected cash known */
  countShift(count: CashCount): Promise<CountResult>
  /** Closes the shift with its last count; the PIN is needed when the difference is over the limit */
  closeShift(pin: string): Promise<ShiftReport>
  /** Cash put in and taken out on the open shift */
  cashMovements(): Promise<CashMovement[]>
  cashMovement(id: string): Promise<CashMovement>
  /** Cash slips that never printed, or else the latest one */
  slipsToPrint(): Promise<CashMovement[]>
  /** A closed shift */
  shiftReport(id: string): Promise<ShiftReport>
  /** Summaries that never printed, or else the latest one */
  shiftsToPrint(): Promise<ShiftReport[]>
  /** What this counter sold, for managers only */
  salesReport(days: Days): Promise<SalesReport>
  /** Numbers of recent bills and refunds whose paper never printed */
  unprintedBills(): Promise<string[]>
  /** The item explorer (F5) */
  exploreItems(query: ItemQuery): Promise<ItemResults>
  /** Sells an item by weight at this price for a kilo, or by the piece again (null); managers only */
  setKgPrice(productId: string, pricePaise: number | null): Promise<Product>
  /** Adds or changes the item's other MRP, or takes it away (null); managers only */
  setSecondPrice(productId: string, second: SecondPrice | null): Promise<Product>
  /** For managers: how many items each of the item checks lists */
  itemCheckCounts(): Promise<Record<ItemCheck, number>>
  /** For managers: one item checks list */
  checkItems(check: ItemCheck): Promise<CheckedItems>
  /** One item as the explorer shows it */
  getItem(id: string): Promise<Item | null>
  /** An item's barcodes, the main one first */
  itemBarcodes(productId: string): Promise<ItemBarcode[]>
  /** For managers: a pack's barcode, the main one if the item has none, else one more */
  addBarcode(productId: string, barcode: string): Promise<Item>
  /** For managers: one added on the counter by mistake */
  removeBarcode(productId: string, barcode: string): Promise<Item>
  /** The drawer was opened without a sale (F9), for the shift summary */
  noteDrawerOpened(place: DrawerPlace): Promise<void>
  /** Records the drawer opened with no sale; a cashier needs a manager's PIN. The drawer itself is opened by printing */
  openNoSale(reason: string, pin: string): Promise<void>
  /** Something taken off the bill before it was paid */
  noteBillChange(input: BillChangeInput): Promise<void>
  /** For managers: a day of the counter's record ("2026-12-17") */
  counterRecord(day: string): Promise<CounterRecord>
  /** A business buyer billed on this counter before, by GSTIN */
  findBuyer(gstin: string): Promise<Buyer | null>
  /** The manager whose PIN this is; a wrong one counts towards the lockout */
  checkManagerPin(pin: string): Promise<string>
  /** A customer billed on this counter before, by mobile number */
  findCustomer(phone: string): Promise<Customer | null>
  /** The customer's points balance on this counter */
  customerPoints(phone: string): Promise<number>
  /** The Customers window: by digits of the number or part of the name; empty, the latest */
  listCustomers(search: string): Promise<CustomerSummary[]>
  /** Managers */
  renameCustomer(phone: string, name: string): Promise<void>
  /** Customers billed on this counter whose number ends in these 4 digits, latest first */
  customersEnding(digits: string): Promise<Customer[]>
  /** Writes something that went wrong on screen to the counter's log */
  logProblem(message: string): Promise<void>
  /** For managers: the newest lines of the log, newest last */
  readLog(): Promise<string[]>
  /** For managers: the whole log into the backup folder; returns the file's name */
  saveLogToBackup(): Promise<string>
  /** Whether the computer's date can be trusted for bills */
  clockStatus(): Promise<ClockStatus>
  /** For managers: a new price and MRP (null: none), kept with who changed it */
  setPrice(productId: string, price: Pick<Product, "pricePaise" | "mrpPaise">): Promise<Product>
  itemSales(productId: string): Promise<ItemSales>
  listProducts(): Promise<Product[]>
  searchProducts(query: string): Promise<Product[]>
  /** Thumbnails: the renderer resizes photos (Chromium decodes WebP everywhere), the main process stores them */
  pendingThumbnails(): Promise<string[]>
  downloadProductImage(productId: string): Promise<ImageDownload>
  saveThumbnail(productId: string, images: { thumb: Uint8Array; large: Uint8Array }): Promise<void>
  /** Development only: simulate a keyboard-wedge barcode scan */
  devScan(barcode: string, gapMs: number): Promise<void>
}
