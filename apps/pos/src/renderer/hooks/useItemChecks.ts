import { useCallback, useEffect, useState } from "react"
import { ipcErrorMessage } from "../../shared/errors"
import type { CheckedItems, ItemCheck } from "../../shared/itemChecks"
import type { Item } from "../../shared/items"
import { pos } from "../lib/api"

/** One item checks list at a time, a highlighted row in it, and that row's item in full */
export function useItemChecks() {
  const [check, setCheck] = useState<ItemCheck>("changed")
  const [counts, setCounts] = useState<Record<ItemCheck, number> | null>(null)
  const [list, setList] = useState<CheckedItems | null>(null)
  const [index, setIndex] = useState(0)
  const [item, setItem] = useState<Item | null>(null)
  const [error, setError] = useState<string | null>(null)
  /** Counts the reloads, so the details are read again too */
  const [turn, setTurn] = useState(0)
  const failed = (err: unknown) => setError(ipcErrorMessage(err))
  /** Again after a fix: the fixed item stays highlighted, also when the list puts it first; one that left the list hands over to the next */
  const reload = useCallback((fixedId: string | null = null) => {
    setTurn((t) => t + 1)
    void pos.itemCheckCounts().then(setCounts, failed)
    void pos.checkItems(check).then((next) => {
      setList(next)
      const at = next.items.findIndex((i) => i.id === fixedId)
      setIndex((i) => (at >= 0 ? at : Math.max(0, Math.min(i, next.items.length - 1))))
    }, failed)
  }, [check])
  useEffect(() => reload(), [reload])
  const chosen = list?.items[index]?.id ?? null
  useEffect(() => {
    setItem(null)
    if (chosen) void pos.getItem(chosen).then(setItem, failed)
  }, [chosen, turn])
  const choose = (next: ItemCheck) => {
    if (next === check) return
    setList(null)
    setIndex(0)
    setCheck(next)
  }
  const move = (by: number) => setIndex((i) => Math.max(0, Math.min(i + by, (list?.items.length ?? 1) - 1)))
  return { check, choose, counts, list, index, setIndex, move, item, error, reload }
}
