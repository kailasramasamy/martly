import { contextBridge, ipcRenderer } from "electron"
import { IPC } from "../shared/ipc"
import type { PosApi } from "../shared/types"

const api: PosApi = {
  findByBarcode: (barcode) => ipcRenderer.invoke(IPC.findByBarcode, barcode),
  saveSale: (input) => ipcRenderer.invoke(IPC.saveSale, input),
  getSettings: () => ipcRenderer.invoke(IPC.getSettings),
  saveSettings: (settings) => ipcRenderer.invoke(IPC.saveSettings, settings),
  print: (bytes, saleId) => ipcRenderer.invoke(IPC.print, bytes, saleId),
  saveCurrentBill: (lines) => ipcRenderer.invoke(IPC.saveCurrentBill, lines),
  loadCurrentBill: () => ipcRenderer.invoke(IPC.loadCurrentBill),
  holdBill: (lines, note) => ipcRenderer.invoke(IPC.holdBill, lines, note),
  listHeldBills: () => ipcRenderer.invoke(IPC.listHeldBills),
  resumeHeldBill: (id, onScreen) => ipcRenderer.invoke(IPC.resumeHeldBill, id, onScreen),
  approveMoney: (request, pin) => ipcRenderer.invoke(IPC.approveMoney, request, pin),
  confirmMoney: () => ipcRenderer.invoke(IPC.confirmMoney),
  dropMoney: () => ipcRenderer.invoke(IPC.dropMoney),
  pendingMoney: () => ipcRenderer.invoke(IPC.pendingMoney),
  refund: (input, pin) => ipcRenderer.invoke(IPC.refund, input, pin),
  hasPin: () => ipcRenderer.invoke(IPC.hasPin),
  setPin: (next, current) => ipcRenderer.invoke(IPC.setPin, next, current),
  listBills: (search) => ipcRenderer.invoke(IPC.listBills, search),
  getBill: (id) => ipcRenderer.invoke(IPC.getBill, id),
  unprintedBills: () => ipcRenderer.invoke(IPC.unprintedBills),
  exploreItems: (query) => ipcRenderer.invoke(IPC.exploreItems, query),
  itemSales: (productId) => ipcRenderer.invoke(IPC.itemSales, productId),
  listProducts: () => ipcRenderer.invoke(IPC.listProducts),
  searchProducts: (query) => ipcRenderer.invoke(IPC.searchProducts, query),
  pendingThumbnails: () => ipcRenderer.invoke(IPC.pendingThumbnails),
  downloadProductImage: (productId) => ipcRenderer.invoke(IPC.downloadProductImage, productId),
  saveThumbnail: (productId, images) => ipcRenderer.invoke(IPC.saveThumbnail, productId, images),
  devScan: (barcode, gapMs) => ipcRenderer.invoke(IPC.devScan, barcode, gapMs),
}

contextBridge.exposeInMainWorld("pos", api)
