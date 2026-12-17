import type { Notice } from "../hooks/useBilling"

/** A message at the bottom of a window that covers the top bar's own line. */
export function NoticeBar({ notice }: { notice: Notice }) {
  return <p className={`px-4 py-2 text-white ${notice.tone === "error" ? "bg-red-500" : "bg-emerald-600"}`}>{notice.text}</p>
}
