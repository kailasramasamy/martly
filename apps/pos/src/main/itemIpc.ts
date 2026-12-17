import { IPC } from "../shared/ipc"
import type { ItemQuery } from "../shared/items"
import type { SecondPrice } from "../shared/mrp"
import type { Db } from "./db"
import type { ItemCheck } from "../shared/itemChecks"
import { handle } from "./handle"
import { checkItems, itemCheckCounts } from "./itemChecks"
import { downloadProductImage, pendingThumbnails, saveThumbnail, type ResizedImages } from "./images"
import { exploreItems, getItem, itemSales } from "./items"
import { addBarcode, itemBarcodes, removeBarcode } from "./barcodes"
import { setPrice, type NewPrice } from "./prices"
import { findByBarcode, listProducts, setKgPrice, setSecondPrice } from "./products"
import { searchProducts } from "./search"
import type { CounterSession } from "./session"

/** Finding items, their photos, and the prices managers set on the counter */
export function registerItemIpc(db: Db, session: CounterSession, thumbDir: string): void {
  handle(IPC.findByBarcode, (_e, barcode: string) => findByBarcode(db, barcode))
  handle(IPC.exploreItems, (_e, query: ItemQuery) => exploreItems(db, query))
  handle(IPC.setKgPrice, (_e, productId: string, pricePaise: number | null) => {
    session.requireManager()
    return setKgPrice(db, productId, pricePaise)
  })
  handle(IPC.setSecondPrice, (_e, productId: string, second: SecondPrice | null) => {
    session.requireManager()
    return setSecondPrice(db, productId, second)
  })
  handle(IPC.setPrice, (_e, productId: string, price: NewPrice) => setPrice(db, productId, price, session.requireManager().id))
  handle(IPC.itemCheckCounts, () => {
    session.requireManager()
    return itemCheckCounts(db)
  })
  handle(IPC.checkItems, (_e, check: ItemCheck) => {
    session.requireManager()
    return checkItems(db, check)
  })
  handle(IPC.getItem, (_e, id: string) => getItem(db, id))
  handle(IPC.itemBarcodes, (_e, productId: string) => itemBarcodes(db, productId))
  handle(IPC.addBarcode, (_e, productId: string, barcode: string) => addBarcode(db, productId, barcode, session.requireManager().id))
  handle(IPC.removeBarcode, (_e, productId: string, barcode: string) => removeBarcode(db, productId, barcode, session.requireManager().id))
  handle(IPC.itemSales, (_e, productId: string) => itemSales(db, productId))
  handle(IPC.listProducts, () => listProducts(db))
  handle(IPC.searchProducts, (_e, query: string) => searchProducts(db, query))
  handle(IPC.pendingThumbnails, () => pendingThumbnails(db))
  handle(IPC.downloadProductImage, (_e, id: string) => downloadProductImage(db, id))
  handle(IPC.saveThumbnail, (_e, id: string, images: ResizedImages) => saveThumbnail(db, thumbDir, id, images))
}
