import { useState } from "react"
import type { Product } from "../../shared/types"

/** What has to be known about an item before it goes on the bill */
export interface Question {
  id: string
  kind: "weight" | "mrp"
  product: Product
  /** The number typed before it, as in "6*" */
  typed: number | null
  /** Its weight on the bill is replaced, not added to */
  replaces: boolean
  /** The red row it was scanned as; that goes away once it is billed */
  missed?: string
}

/** Questions are asked one at a time: an item scanned before the window opened waits for its turn. */
export function useQuestions() {
  const [queue, setQueue] = useState<Question[]>([])
  const ask = (kind: Question["kind"], product: Product, { typed = null, replaces = false, missed }: Partial<Question> = {}) =>
    setQueue((now) => [...now, { id: crypto.randomUUID(), kind, product, typed, replaces, missed }])
  const next = () => setQueue((now) => now.slice(1))
  return { question: queue[0] as Question | undefined, ask, next }
}
