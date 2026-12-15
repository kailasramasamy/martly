import type { Payment, PaymentMethod } from "./payments"

/** Money is always integer paise; selling prices are GST-inclusive (MRP-style). */
export interface Product {
  id: string
  barcode: string
  name: string
  nameTa: string | null
  hsn: string
  gstRate: number
  pricePaise: number
}

export interface CartLine {
  product: Product
  qty: number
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
}

/** Prices and totals are recomputed in the main process from its own product table. */
export interface SaleInput {
  lines: { productId: string; qty: number }[]
  /** One or more parts (cash, UPI, card) that together cover the bill */
  payments: Payment[]
}

export interface SavedSale {
  id: string
  invoiceNo: string
  createdAt: string
  totals: BillTotals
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
}

/** A saved bill in full, with each product as it was when sold */
export interface SavedBill extends BillSummary {
  lines: CartLine[]
  totals: BillTotals
  payments: Payment[]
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
  gstin: string
  counterCode: string
  /** The shop's UPI ID (e.g. psbstores@okaxis); the payment QR is made from it. Empty: no QR shown */
  upiId: string
}

export interface PosSettings {
  printer: PrinterConfig
  store: StoreInfo
}

/** The API the preload script exposes to the renderer as window.pos */
export interface PosApi {
  findByBarcode(barcode: string): Promise<Product | null>
  saveSale(input: SaleInput): Promise<SavedSale>
  getSettings(): Promise<PosSettings>
  saveSettings(settings: PosSettings): Promise<void>
  /** saleId: the bill this is the receipt of, so it's remembered as printed */
  print(bytes: Uint8Array, saleId?: string): Promise<PrintResult>
  /** Latest bills, or those matching a bill number, amount or date */
  listBills(search: string): Promise<BillSummary[]>
  getBill(id: string): Promise<SavedBill | null>
  /** Numbers of recent bills whose receipt never printed */
  unprintedBills(): Promise<string[]>
  listProducts(): Promise<Product[]>
  searchProducts(query: string): Promise<Product[]>
  /** Thumbnails: the renderer resizes photos (Chromium decodes WebP everywhere), the main process stores them */
  pendingThumbnails(): Promise<string[]>
  downloadProductImage(productId: string): Promise<ImageDownload>
  saveThumbnail(productId: string, images: { thumb: Uint8Array; large: Uint8Array }): Promise<void>
  /** Development only: simulate a keyboard-wedge barcode scan */
  devScan(barcode: string, gapMs: number): Promise<void>
}
