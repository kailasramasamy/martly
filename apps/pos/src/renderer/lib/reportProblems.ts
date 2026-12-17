import { pos } from "./api"

/** Errors on screen that nothing else caught go to the counter's log */
export function reportProblems(): void {
  window.addEventListener("error", (e) => void pos.logProblem(e.error instanceof Error ? (e.error.stack ?? e.error.message) : e.message))
  window.addEventListener("unhandledrejection", (e) => void pos.logProblem(e.reason instanceof Error ? (e.reason.stack ?? e.reason.message) : String(e.reason)))
}
