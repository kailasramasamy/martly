export type Role = "cashier" | "manager"

export const ROLE_LABEL: Record<Role, string> = { cashier: "Cashier", manager: "Manager" }

export interface Staff {
  id: string
  name: string
  role: Role
  /** False once they have left: they can't log in, but their bills keep their name */
  active: boolean
}

export interface StaffInput {
  name: string
  role: Role
  pin: string
}

export interface StaffChange {
  role: Role
  active: boolean
  /** Null keeps the PIN */
  pin: string | null
}

/** Who did something and on which shift; saved with every bill, refund and cash movement. */
export interface Stamp {
  staffId: string
  shiftId: string
}

export const isPin = (pin: string): boolean => /^\d{4,8}$/.test(pin)

/** Why this person can't be saved, or null when they can. */
export function staffProblem({ name, pin }: StaffInput): string | null {
  if (name.trim().length < 2 || name.trim().length > 24) return "The name must be 2 to 24 letters"
  if (!isPin(pin)) return "The PIN must be 4 to 8 digits"
  return null
}
