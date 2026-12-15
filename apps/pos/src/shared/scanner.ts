/**
 * Tells a keyboard-wedge barcode scan (TVS BS-i302g in USB keyboard mode, Enter suffix)
 * apart from a person typing: a scan is a burst of characters with tiny gaps, then Enter.
 */
export interface ScanDetectorOptions {
  maxGapMs: number
  minLength: number
}

export const DEFAULT_SCAN_OPTIONS: ScanDetectorOptions = { maxGapMs: 35, minLength: 4 }

export interface ScanDetector {
  /** Feed one key; returns the barcode when Enter completes a scan, otherwise null. */
  push(key: string, timeMs: number): string | null
}

export function createScanDetector(options = DEFAULT_SCAN_OPTIONS): ScanDetector {
  let buffer = ""
  let lastTime = -Infinity

  return {
    push(key, timeMs) {
      // scanners hold Shift for capital letters; that isn't a break in the burst
      if (key === "Shift") return null
      const gap = timeMs - lastTime
      lastTime = timeMs
      if (key === "Enter") {
        const code = buffer
        buffer = ""
        return code.length >= options.minLength && gap <= options.maxGapMs ? code : null
      }
      if (key.length !== 1) {
        buffer = ""
        return null
      }
      buffer = gap <= options.maxGapMs ? buffer + key : key
      return null
    },
  }
}
