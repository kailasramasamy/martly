export const IPC = {
  findByBarcode: "pos:find-by-barcode",
  saveSale: "pos:save-sale",
  listBills: "pos:list-bills",
  getBill: "pos:get-bill",
  unprintedBills: "pos:unprinted-bills",
  getSettings: "pos:get-settings",
  saveSettings: "pos:save-settings",
  print: "pos:print",
  listProducts: "pos:list-products",
  searchProducts: "pos:search-products",
  pendingThumbnails: "pos:pending-thumbnails",
  downloadProductImage: "pos:download-product-image",
  saveThumbnail: "pos:save-thumbnail",
  /** Registered only in development builds */
  devScan: "dev:scan",
} as const
