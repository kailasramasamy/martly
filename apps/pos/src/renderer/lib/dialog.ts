import type { PendingMoney } from "../../shared/refunds"
import type { CartLine, Product } from "../../shared/types"

/** The one dialog open over the billing screen, if any; keyboard cart keys only work with none open. */
export type Dialog =
  | { kind: "none" }
  | { kind: "pay" }
  | { kind: "settings" }
  | { kind: "help" }
  | { kind: "items" }
  | { kind: "bills" }
  | { kind: "hold" }
  | { kind: "held" }
  | { kind: "changes" }
  | { kind: "pending"; pending: PendingMoney }
  | { kind: "clear" }
  | { kind: "remove"; line: CartLine }
  | { kind: "zoom"; product: Product }

export const NO_DIALOG: Dialog = { kind: "none" }
