import type { PreviewOp } from "../src/shared/escpos/decoder"
import { monoBitmapToPng } from "./png"

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")

function opToHtml(op: PreviewOp): string {
  switch (op.type) {
    case "text": {
      const style = `text-align:${op.align};font-weight:${op.bold ? 700 : 400};font-size:${op.large ? 2 : 1}em`
      return `<div class="t" style="${style}">${escapeHtml(op.text) || "&nbsp;"}</div>`
    }
    case "image": {
      const src = `data:image/png;base64,${monoBitmapToPng(op.image).toString("base64")}`
      return `<div style="text-align:${op.align}"><img src="${src}" style="width:100%"></div>`
    }
    case "feed":
      return `<div style="height:${op.lines * 1.2}em"></div>`
    case "cut":
      return `<div class="cut">✂ - - - - - paper cut - - - - -</div>`
    case "drawer":
      return `<div class="drawer">[cash drawer opened]</div>`
  }
}

/** One simulated print job as a standalone HTML page; images span the paper width as on the printer. */
export function receiptToHtml(ops: PreviewOp[], title: string, charsPerLine: number): string {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>
body{background:#e2e8f0;font-family:Menlo,"DejaVu Sans Mono",monospace;padding:24px}
.paper{background:#fff;width:${charsPerLine}ch;margin:auto;padding:16px;box-shadow:0 2px 8px #0003}
.t{white-space:pre;line-height:1.2}.cut{color:#94a3b8;text-align:center;margin:8px 0}
.drawer{color:#059669;text-align:center;font-size:.8em}img{image-rendering:pixelated}
</style></head><body><div class="paper">${ops.map(opToHtml).join("\n")}</div></body></html>`
}
