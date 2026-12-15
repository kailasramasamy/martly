/** A long run of digits: a whole barcode, not the start of a search. */
export const isFullBarcode = (text: string) => /^\d{8,}$/.test(text.trim())

/**
 * Which search result Enter picks. A long run of digits is a barcode being scanned or typed in
 * full, so Enter looks it up exactly (nothing pre-selected); anything else pre-selects the top match.
 */
export function defaultSelection(query: string, resultCount: number): number {
  if (resultCount === 0 || isFullBarcode(query)) return -1
  return 0
}

/** Arrow keys move through the results and wrap around; -1 means "none selected". */
export function moveSelection(current: number, delta: 1 | -1, resultCount: number): number {
  if (resultCount === 0) return -1
  if (current < 0) return delta === 1 ? 0 : resultCount - 1
  return (current + delta + resultCount) % resultCount
}
