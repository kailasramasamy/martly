import { pos } from "./api"

/** thumb: twice the largest list size (48 px) for sharp high-density screens; large: tap-to-enlarge */
const SIZES = { thumb: 96, large: 480 } as const

async function shrink(image: ImageBitmap, box: number, quality: number): Promise<Uint8Array> {
  const scale = Math.min(box / image.width, box / image.height, 1)
  const canvas = new OffscreenCanvas(Math.round(image.width * scale), Math.round(image.height * scale))
  canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height)
  const blob = await canvas.convertToBlob({ type: "image/webp", quality })
  return new Uint8Array(await blob.arrayBuffer())
}

/** Makes both sizes from a downloaded photo (WebP, JPEG or PNG); returns null if it can't be decoded. */
async function makeImages(bytes: Uint8Array): Promise<{ thumb: Uint8Array; large: Uint8Array } | null> {
  let image: ImageBitmap
  try {
    image = await createImageBitmap(new Blob([bytes as BlobPart]))
  } catch (err) {
    if (err instanceof DOMException && err.name === "InvalidStateError") return null
    throw err
  }
  const images = { thumb: await shrink(image, SIZES.thumb, 0.8), large: await shrink(image, SIZES.large, 0.82) }
  image.close()
  return images
}

let running: Promise<number> | null = null

/**
 * Fills in missing thumbnails in the background, one at a time so billing is never slowed.
 * Stops at the first failed download (usually no internet); the rest are tried on the next start.
 * A second call while one is running joins it instead of downloading everything twice.
 */
export function cacheThumbnails(): Promise<number> {
  running ??= fillThumbnails().finally(() => (running = null))
  return running
}

async function fillThumbnails(): Promise<number> {
  let saved = 0
  for (const productId of await pos.pendingThumbnails()) {
    const photo = await pos.downloadProductImage(productId)
    if (!photo) break
    const images = await makeImages(photo)
    if (!images) continue
    await pos.saveThumbnail(productId, images)
    saved++
  }
  return saved
}
