const SHORTEST = 4
const LONGEST = 30

/** What's wrong with a barcode typed or scanned for an item, or null */
export function barcodeProblem(barcode: string): string | null {
  const code = barcode.trim()
  if (code === "") return "Scan the pack, or type its barcode"
  if (/\s/.test(code)) return "A barcode has no spaces"
  if (code.length < SHORTEST || code.length > LONGEST) return `A barcode has ${SHORTEST} to ${LONGEST} characters`
  return null
}
