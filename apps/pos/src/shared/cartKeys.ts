/** Keyboard rules for the billing screen, kept free of React so they can be unit-tested. */

export const MAX_QTY = 9999
export const PAGE_ROWS = 8

/**
 * "6*" in front of a scan or search means quantity 6 (the usual supermarket multiplier key).
 * "6*" on its own sets the highlighted line to 6. For an item sold by weight it is kilos: "1.250*".
 */
export function parseQtyPrefix(text: string): { qty: number | null; rest: string } {
  const match = /^\s*(\d{1,4}(?:\.\d{1,3})?|\.\d{1,3})\s*\*\s*(.*)$/.exec(text)
  if (!match) return { qty: null, rest: text.trim() }
  const qty = Number(match[1])
  if (qty <= 0 || qty > MAX_QTY) return { qty: null, rest: text.trim() }
  return { qty, rest: match[2].trim() }
}

export type CartKeyAction =
  | { type: "move"; index: number }
  | { type: "qty"; delta: 1 | -1 }
  | { type: "remove" }
  | { type: "zoom" }
  | { type: "discount" }
  | { type: "resetHighlight" }

const MOVES: Record<string, (index: number, count: number) => number> = {
  ArrowUp: (i) => i - 1,
  ArrowDown: (i) => i + 1,
  PageUp: (i) => i - PAGE_ROWS,
  PageDown: (i) => i + PAGE_ROWS,
  Home: () => 0,
  End: (_i, count) => count - 1,
}

/**
 * What a key does to the cart. Keys that would edit text (+, −, Delete, Space, Home, End)
 * only act when the barcode box is empty, so typing names and barcodes is never disturbed.
 * highlighted is -1 when no line is chosen (after a failed scan); moving then starts from the bottom.
 */
export function cartKeyAction(key: string, boxEmpty: boolean, highlighted: number, count: number): CartKeyAction | null {
  if (count === 0) return null
  const move = MOVES[key]
  if (move && (boxEmpty || key.startsWith("Arrow") || key.startsWith("Page"))) {
    return { type: "move", index: Math.min(count - 1, Math.max(0, move(highlighted < 0 ? count : highlighted, count))) }
  }
  if (!boxEmpty) return null
  if (key === "+" || key === "=") return { type: "qty", delta: 1 }
  if (key === "-") return { type: "qty", delta: -1 }
  if (key === "Delete") return { type: "remove" }
  if (key === " ") return { type: "zoom" }
  if (key === "%") return { type: "discount" }
  if (key === "Escape") return { type: "resetHighlight" }
  return null
}
