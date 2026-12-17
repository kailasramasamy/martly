import type { Session } from "../../shared/cash"
import type { PendingMoney } from "../../shared/refunds"
import type { CartLine, Product } from "../../shared/types"

/** The one dialog open over the billing screen, if any; keyboard cart keys only work with none open. */
export type Dialog =
  | { kind: "none" }
  | { kind: "pay" }
  | { kind: "settings" }
  | { kind: "help" }
  | { kind: "items" }
  /** search: opened from Customers, with their number */
  | { kind: "bills"; search?: string }
  | { kind: "customers" }
  | { kind: "hold" }
  | { kind: "held" }
  | { kind: "changes" }
  | { kind: "pending"; pending: PendingMoney }
  | { kind: "clear" }
  | { kind: "remove"; line: CartLine }
  | { kind: "unlisted"; barcode: string }
  | { kind: "removeMissed"; barcode: string }
  | { kind: "unlistedList" }
  | { kind: "itemChecks" }
  | { kind: "record" }
  | { kind: "ask" }
  | { kind: "zoom"; product: Product }
  | { kind: "discount"; line: CartLine }
  | { kind: "login" }
  | { kind: "opening" }
  | { kind: "cash" }
  | { kind: "close" }
  | { kind: "sales" }

export const NO_DIALOG: Dialog = { kind: "none" }

interface Waiting {
  session: Session
  pending: PendingMoney | null
  /** Items changed on a bill that came back */
  hasChanges: boolean
  /** An item waits for its weight or MRP */
  asking: boolean
  opened: Dialog
}

/** What must be dealt with first: who is here, money left halfway, then the drawer. Only then whatever was opened. */
export function topDialog({ session, pending, hasChanges, asking, opened }: Waiting): Dialog {
  if (!session.staff) return { kind: "login" }
  if (pending) return { kind: "pending", pending }
  // a counter that isn't set up yet is set up before its first shift
  if (opened.kind === "settings" || opened.kind === "close") return opened
  if (session.mustClose) return { kind: "close" }
  // a manager can look at the sales without opening the drawer
  if (!session.shift) return opened.kind === "sales" ? opened : { kind: "opening" }
  // before payment or hold opens on a bill it isn't on yet; over the item explorer, which keeps its place
  if (asking && opened.kind !== "items") return { kind: "ask" }
  return opened.kind === "none" && hasChanges ? { kind: "changes" } : opened
}
