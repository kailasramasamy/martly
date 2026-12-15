import { randomUUID } from "node:crypto"
import { existsSync } from "node:fs"
import { rename, writeFile } from "node:fs/promises"
import { join } from "node:path"
import type { ImageDownload } from "../shared/types"
import type { Db } from "./db"

const DOWNLOAD_TIMEOUT_MS = 15_000
const MAX_DOWNLOAD_BYTES = 2_000_000
const SAFE_ID = /^[A-Za-z0-9-]{1,64}$/

/** thumb: lists and the cart; large: tap-to-enlarge, to check the photo against the pack in hand */
export type ImageSize = "thumb" | "large"
const MAX_BYTES: Record<ImageSize, number> = { thumb: 100_000, large: 400_000 }

export class InvalidThumbnailError extends Error {}

export const thumbnailPath = (dir: string, productId: string, size: ImageSize = "thumb"): string | null =>
  SAFE_ID.test(productId) ? join(dir, size === "thumb" ? `${productId}.webp` : `${productId}.large.webp`) : null

/** Products the shop stocks whose photo has no thumbnail yet, or changed since the thumbnail was made. */
export function pendingThumbnails(db: Db): string[] {
  const rows = db
    .prepare("SELECT id FROM products WHERE stocked = 1 AND image_url IS NOT NULL AND (thumb_of IS NULL OR thumb_of <> image_url)")
    .all() as { id: string }[]
  return rows.map((r) => r.id)
}

/**
 * Downloads a product's photo from Martly's CDN, telling a photo that can't work (skip it) apart from
 * no internet or a CDN fault (stop, and try the rest on a later start).
 */
export async function downloadProductImage(db: Db, productId: string): Promise<ImageDownload> {
  const row = db.prepare("SELECT image_url FROM products WHERE id = ?").get(productId) as { image_url: string | null } | undefined
  if (!row?.image_url?.startsWith("https://")) return { status: "bad" }
  try {
    const res = await fetch(row.image_url, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) })
    if (res.status >= 500 || res.status === 429) return { status: "offline" }
    const length = Number(res.headers.get("content-length") ?? 0)
    if (!res.ok || !res.headers.get("content-type")?.startsWith("image/") || length > MAX_DOWNLOAD_BYTES) return { status: "bad" }
    return { status: "ok", bytes: new Uint8Array(await res.arrayBuffer()) }
  } catch (err) {
    // fetch reports network failures as TypeError and timeouts as a TimeoutError DOMException
    if (err instanceof TypeError || (err instanceof DOMException && err.name === "TimeoutError")) return { status: "offline" }
    throw err
  }
}

const isWebp = (b: Uint8Array) =>
  b.length > 12 && String.fromCharCode(...b.subarray(0, 4)) === "RIFF" && String.fromCharCode(...b.subarray(8, 12)) === "WEBP"

export type ResizedImages = Record<ImageSize, Uint8Array>

/** Stores both sizes made by the renderer and marks which photo they were made from. */
export async function saveThumbnail(db: Db, dir: string, productId: string, images: ResizedImages): Promise<void> {
  const sizes = Object.keys(MAX_BYTES) as ImageSize[]
  for (const size of sizes) {
    const bytes = images[size]
    if (!thumbnailPath(dir, productId, size) || !(bytes instanceof Uint8Array) || !isWebp(bytes) || bytes.length > MAX_BYTES[size]) {
      throw new InvalidThumbnailError(`Not a valid ${size} image`)
    }
  }
  // write then rename, so a crash never leaves a half-written image that looks complete
  for (const size of sizes) {
    const file = thumbnailPath(dir, productId, size) as string
    const temp = `${file}.${randomUUID()}.tmp`
    await writeFile(temp, images[size])
    await rename(temp, file)
  }
  db.prepare("UPDATE products SET thumb_of = image_url WHERE id = ?").run(productId)
}

export const hasThumbnail = (dir: string, productId: string, size: ImageSize = "thumb"): boolean => {
  const file = thumbnailPath(dir, productId, size)
  return file !== null && existsSync(file)
}
