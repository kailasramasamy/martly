import { test, after } from "node:test"
import assert from "node:assert/strict"
import { createServer } from "node:http"
import type { AddressInfo } from "node:net"
import { mkdtempSync, readFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { openDatabase } from "./db"
import { downloadProductImage, hasThumbnail, InvalidThumbnailError, pendingThumbnails, saveThumbnail, thumbnailPath } from "./images"

const db = openDatabase(":memory:")
const dir = mkdtempSync(join(tmpdir(), "pos-thumbs-"))
const insert = db.prepare("INSERT INTO products (id, barcode, name, hsn, gst_rate, price_paise, image_url) VALUES (?, ?, ?, '0713', 0, 100, ?)")
insert.run("with-photo", "1", "A", "https://cdn.example/a.webp")
insert.run("no-photo", "2", "B", null)
const webp = new Uint8Array([...Buffer.from("RIFF"), 0, 0, 0, 0, ...Buffer.from("WEBPVP8 ")])
const both = { thumb: webp, large: webp }

test("only products with a photo and no thumbnail are pending", async () => {
  assert.deepEqual(pendingThumbnails(db), ["with-photo"])
  await saveThumbnail(db, dir, "with-photo", both)
  assert.deepEqual(pendingThumbnails(db), [])
  assert.deepEqual(new Uint8Array(readFileSync(join(dir, "with-photo.webp"))), webp)
  assert.equal(hasThumbnail(dir, "with-photo", "thumb"), true)
  assert.equal(hasThumbnail(dir, "with-photo", "large"), true)
  assert.equal(thumbnailPath(dir, "with-photo", "large"), join(dir, "with-photo.large.webp"))
})

test("a changed photo makes the thumbnail pending again", () => {
  db.prepare("UPDATE products SET image_url = 'https://cdn.example/a2.webp' WHERE id = 'with-photo'").run()
  assert.deepEqual(pendingThumbnails(db), ["with-photo"])
})

test("refuses unsafe ids and anything that isn't a small WebP", async () => {
  assert.equal(thumbnailPath(dir, "../../etc/passwd"), null)
  await assert.rejects(saveThumbnail(db, dir, "../evil", both), InvalidThumbnailError)
  await assert.rejects(saveThumbnail(db, dir, "with-photo", { thumb: webp, large: new Uint8Array([1, 2, 3]) }), InvalidThumbnailError)
  await assert.rejects(saveThumbnail(db, dir, "no-photo", { thumb: webp } as typeof both), InvalidThumbnailError)
  assert.equal(hasThumbnail(dir, "no-photo"), false, "nothing written when either size is bad")
})

const server = createServer((req, res) => {
  if (req.url === "/ok.webp") res.writeHead(200, { "content-type": "image/webp" }).end(Buffer.from(webp))
  else if (req.url === "/page") res.writeHead(200, { "content-type": "text/html" }).end("<html>")
  else res.writeHead(404).end()
})
await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
after(() => server.close())

test("downloads are https only and a photo that can never work is told apart from being offline", async () => {
  const setUrl = (url: string) => db.prepare("UPDATE products SET image_url = ? WHERE id = 'with-photo'").run(url)
  setUrl(`${base}/ok.webp`)
  assert.deepEqual(await downloadProductImage(db, "with-photo"), { status: "bad" }, "plain http is refused")
  assert.deepEqual(await downloadProductImage(db, "no-photo"), { status: "bad" })
  assert.deepEqual(await downloadProductImage(db, "unknown"), { status: "bad" })
  setUrl("https://127.0.0.1:1/offline.webp")
  assert.deepEqual(await downloadProductImage(db, "with-photo"), { status: "offline" }, "connection refused")
})
