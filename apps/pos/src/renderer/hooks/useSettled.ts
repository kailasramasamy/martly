import { useRef, type KeyboardEvent } from "react"

/** Longer than between the two presses of a double Enter */
export const SETTLE_MS = 600

/** False for a key that was meant for the step before: held down since then, or pressed the moment this one appeared. */
export function useSettled(): (e: KeyboardEvent) => boolean {
  const shownAt = useRef(performance.now())
  return (e) => !e.repeat && e.timeStamp - shownAt.current >= SETTLE_MS
}
