export const IPC = {
  findByBarcode: "pos:find-by-barcode",
  saveSale: "pos:save-sale",
  getSettings: "pos:get-settings",
  saveSettings: "pos:save-settings",
  print: "pos:print",
  listProducts: "pos:list-products",
  searchProducts: "pos:search-products",
  /** Registered only in development builds */
  devScan: "dev:scan",
} as const
