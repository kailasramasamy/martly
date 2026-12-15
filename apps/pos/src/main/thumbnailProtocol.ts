import { pathToFileURL } from "node:url"
import { net, protocol } from "electron"
import { THUMB_SCHEME } from "../shared/thumbnails"
import { hasThumbnail, thumbnailPath } from "./images"

/** Must run before the app is ready. */
export function registerThumbnailScheme(): void {
  protocol.registerSchemesAsPrivileged([{ scheme: THUMB_SCHEME, privileges: { standard: true, secure: true } }])
}

/** Serves cached images from disk as pos-img://thumb/<id> or pos-img://large/<id>, so the screen never waits on the internet. */
export function serveThumbnails(dir: string): void {
  protocol.handle(THUMB_SCHEME, (request) => {
    const url = new URL(request.url)
    const size = url.host === "large" ? "large" : "thumb"
    const productId = url.pathname.slice(1)
    const file = thumbnailPath(dir, productId, size)
    if (!file || !hasThumbnail(dir, productId, size)) return new Response(null, { status: 404 })
    return net.fetch(pathToFileURL(file).toString())
  })
}
